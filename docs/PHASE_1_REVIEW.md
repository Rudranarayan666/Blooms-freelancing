# Phase 1 — Independent Review

Review of the C1/H3/H4/H5 changes (`docs/PHASE_1_PAYMENT_SECURITY.md`), done after
the implementation. Each item below is a finding, not a restatement of the code.

## Confirmed defects found and fixed

### R1 — Index initializer crashed on a fresh database

`collection.indexes()` throws `ns does not exist` (code 26) when a collection has
never been written. Because startup now awaits index creation, a brand-new
deployment could not start.

**Fix:** treat code 26 as "no indexes yet" in `currentIndexNames()`
(`src/backend/database/indexes.ts`). Regression test:
`tests/integration-indexes.test.ts`.

### R2 — A matching index count could hide a missing critical index

The initializer skipped `createIndexes()` when the number of existing indexes
matched the schema. If an operator dropped the idempotency index and added an
unrelated one, the counts matched and the index was never rebuilt. Startup then
failed the verification step without trying to repair it.

**Fix:** always run `createIndexes()` for a model that is missing a critical index,
whatever the counts say.

### R3 — Duplicate checkout could fall back to the prepaid screen

When a repeated checkout hit the idempotency constraint and the Razorpay order
could not be re-attached (for example an order older than 30 minutes), the
previous code returned the order with `razorpay: null`. The storefront then showed
"order reserved, pay by UPI" for an unpaid Razorpay order.

**Fix:** in `resolveDuplicateIdempotentCheckout`, return HTTP 409
`ORDER_NOT_PAYABLE` unless the order is already paid.

### R4 — Test process did not exit with a database URI

`tests/api-handlers.test.ts` passed when no database was configured. With
`MONGODB_URI` set, some handlers open the shared Mongoose connection and the test
process stayed alive until it was killed. It looked like a failing test.

**Fix:** the file now disconnects Mongoose in `test.after`.

## Missing test added

The `payment.authorized` webhook path (capture, then mark paid) had no database
test. It now has one, with a mocked Razorpay API:
`tests/integration-webhook-capture.test.ts`. It asserts that the capture call is
made exactly once and that the order ends as `paid` / `confirmed`.

## Checked and found sound

- **Capture lifecycle:** `ensureRazorpayPaymentCaptured` re-reads the payment after
  capture, so a payment that the account auto-captured is not rejected.
- **Idempotency:** the unique `customer.uid + idempotencyKey` index is the only
  arbiter of a duplicate checkout; the losing request reads the winner's order.
- **Late capture on a cancelled order:** stock is re-reserved first; if that fails,
  `refundRequired` is set and the order is closed as `refunded`. A paid order is
  never silently fulfilled without stock.
- **Refund retry:** the `refundAttempt` marker plus `notes.refundAttemptId` survives
  a crash between "refund sent" and "refund recorded"; the retry reads the
  Razorpay refund list instead of creating a second refund.
- **Reconnection:** the stale-promise reconnect path reconnects once before failing.
- **Standalone MongoDB:** a transaction that is unsupported is detected and the
  work is re-run without a session; stock is only released outside the
  transaction when nothing else will roll it back.

## Remaining risks (not fixed)

1. **Partial stock release.** `releaseStockBatch` can release some items and then
   fail. The order gets its reservation flag back, and the retry releases the
   already-released items again. Exactly-once needs a replica-set transaction
   around release + cancel.
2. **Refund amount mismatch.** If a customer is refunded manually in the Razorpay
   dashboard while an attempt marker is in flight, reconciliation records the
   attempt but cannot prove the amount was the one we asked for.
3. **Webhook delivery gaps.** Duplicate protection exists; a permanently lost
   webhook still depends on the reconciliation job.
4. **No live gateway test.** All Razorpay behaviour was tested with mocked HTTP.
   Capture, refund and the `payment.authorized` event must be verified once on a
   real test-mode account.
