# Phase 1 — Payment Security (C1, H3, H4, H5)

**Status:** Implemented and checked locally. Not yet verified against a live Razorpay account.

This document records the payment-safety work only. No credentials are stored here.
See `docs/REMEDIATION_LOG.md` for earlier hardening.

## Scope

| ID | Problem |
|---|---|
| C1 | Authorized Razorpay payments were rejected, so a captured payment could leave the order unconfirmed |
| H3 | A late payment on a cancelled order marked it paid without re-reserving stock |
| H4 | A duplicate checkout returned HTTP 500 instead of the existing order |
| H5 | A refund retry could issue a second refund |

---

## C1 — Authorized payments are captured

**Root cause.** `verifyAndCaptureRazorpayPayment` answered `409 PAYMENT_AWAITING_CAPTURE` for an
`authorized` payment, and no code called the Razorpay capture API. If auto-capture is off on the
account, or a capture fails, the customer's money is held while the order stays `pending`.

**Solution.**

- `razorpay.ts`
  - `captureRazorpayPayment()` posts to `/payments/{id}/capture` with the authorized amount.
  - `ensureRazorpayPaymentCaptured()` returns a captured payment, captures an `authorized` one,
    re-reads it, and fails closed when it is still not captured.
- `payment-service.ts`
  - `verifyAndCaptureRazorpayPayment` settles the payment before confirming the order.
  - The Razorpay webhook also handles `payment.authorized`, so the order confirms even when the
    customer closes the browser.
- The order is only confirmed after Razorpay reports `captured`.

**Behaviour when capture fails.** The route returns `409` and the order stays unpaid. The webhook
retries and the internal reconciliation job looks at the payment again.

---

## H3 — Late payment on a cancelled order

**Root cause.** The pay-marking routine set `paymentStatus: 'paid'` on a cancelled order and wrote a
history note. Stock had already been released, so the order could not be fulfilled, and the order was
both "cancelled" and "paid".

**Solution.**

- On a late capture, stock is re-reserved atomically with `reserveStockBatch`.
- Success: the order returns to `confirmed`, and `inventoryReserved` plus `reservedItems` are recorded.
- Failure: the order stays cancelled, is marked paid, and gets `refundRequired: true` with a clear
  history note. The admin order table shows a red "Refund required" badge.
- If a concurrent webhook confirms the order first, the extra reservation is released again.

---

## H4 — Duplicate checkout race

**Root cause.** The idempotency check was a read followed by an insert. A concurrent duplicate hit
the unique index and surfaced as HTTP 500.

**Solution.**

- Duplicate-key error `11000` is caught around order creation.
- The existing order is loaded and returned, with a payable Razorpay order attached when it is still
  unpaid.
- On standalone MongoDB there is no transaction rollback, so stock reserved by the losing request is
  released. On a replica set the transaction rollback handles it.

---

## H5 — Refund reconciliation

**Root cause.** The refund lock was cleared in `finally` even after Razorpay had created a refund, so
a retry could refund twice. The local record was also updated by mutating a stale document.

**Solution.**

- Before calling Razorpay, the payment stores `refundAttempt { id, amountInr, createdAt }`.
- Every refund carries `notes.refundAttemptId`.
- A retry lists the payment's Razorpay refunds and matches the attempt id. If found, it records that
  refund and does not create a new one. The recorded amount is Razorpay's amount.
- Recording uses an atomic `$addToSet` plus `$inc`, guarded by `refundIds: { $ne: id }`.
- The lock and attempt marker are cleared only after the local write succeeds.
- A completed refund clears `refundRequired` on the order.

---

## Supporting fix — MongoDB reconnect

`connectToDatabase` reused a stale resolved connection promise after a disconnect, so every later
query failed with `MongoNotConnectedError`. The cached promise is now dropped when the connection is
closed. This also matters in production after a network drop.

---

## Modified files (Phase 1)

| File | Change |
|---|---|
| `src/backend/payment/razorpay.ts` | capture, refund listing, `ensureRazorpayPaymentCaptured`, refund notes |
| `src/backend/payment/payment-service.ts` | verify capture, authorized webhook, late-capture recovery, idempotency race, refund reconciliation |
| `src/backend/database/mongodb.ts` | reconnect after a dropped connection |
| `src/backend/database/schemas/commerce.ts` | `Order.refundRequired`, `Payment.refundAttempt` |
| `src/backend/orders/order-service.ts` | map `refundRequired` |
| `src/shared/types/order.ts` | `refundRequired` type |
| `src/frontend/features/admin/components/orders-admin-client.tsx` | "Refund required" badge |
| `tests/stage8-payment-safety.test.ts` | new unit tests |
| `tests/integration-payment-recovery.test.ts` | new database tests |
| `tests/integration-razorpay-db.test.ts` | waits for the webhook unique index |

## Tests run

| Command | Result |
|---|---|
| `npx tsc --noEmit` | pass |
| `npm run lint` | pass |
| `npm test` | 48 pass, 0 fail |
| DB integration tests (local MongoDB) | 6 pass, 0 fail |
| `npm run build` | pass |

Covered: captured passthrough, exact-amount capture, concurrent-capture recovery, awaiting-capture
failure, refusal of failed payments, late capture with and without stock, concurrent duplicate
checkout, refund recovery with a changed amount, and a full refund that blocks a second refund.

## Remaining risks

- No live Razorpay account was used. Capture, the `payment.authorized` webhook, and refund recovery
  were tested only with mocked HTTP responses.
- Transactions were not exercised. The local MongoDB is standalone, so tests ran the fallback path.
- The `payment.authorized` event must be enabled in the Razorpay dashboard for webhook capture.
- Refund recovery depends on Razorpay returning refund `notes`. If the list API omits them after a
  timeout, a retry could still create a second refund. This needs one live test.
- Schema indexes are created in the background by Mongoose on first connect. Phase 3 of this work
  adds an explicit startup index check.
