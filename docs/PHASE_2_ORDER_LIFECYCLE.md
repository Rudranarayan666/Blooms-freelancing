# Phase 2 — Order Lifecycle (C2)

**Status:** Implemented and checked against a local MongoDB (standalone).

## Problem

Prepaid (WhatsApp) orders never expired. An authenticated user could create five
pending orders every 30 minutes, and each one held its stock reservation forever.
Those unpaid orders also counted as coupon redemptions, so a customer who abandoned
checkout could not use the coupon again.

## Policy

| Payment method | Reservation window | Action when it ends |
|---|---|---|
| Razorpay | 30 minutes (unchanged) | Check Razorpay first, then cancel and release stock |
| Prepaid / WhatsApp | 24 hours (`PREPAID_ORDER_EXPIRY_HOURS`, 1–168) | Cancel and release stock |

Orders created before this change have no `expiresAt`. They are treated as expired
once they are older than the prepaid window.

## How cancellation works

`expireUnpaidOrder()` uses three atomic steps:

1. **Claim the reservation.** `findOneAndUpdate` matches `status: 'pending'`,
   `paymentStatus: { $ne: 'paid' }`, `inventoryReserved: true`, and sets
   `inventoryReserved: false`. Only one worker can win this update.
2. **Release stock** with the exact reserved items (or the order items when no
   snapshot exists). If the release fails, the reservation flag is restored and the
   error is rethrown, so a later run retries instead of leaking stock.
3. **Cancel the order.** `findOneAndUpdate` sets `status: 'cancelled'`,
   `paymentStatus: 'failed'`, clears `expiresAt`, and appends a history entry.

If step 3 finds the order already paid, the released stock is reserved again, so a
payment is never left without stock.

Repeated or concurrent reconciliation cannot release stock twice: after step 1 the
order is no longer owned by any worker, and after step 3 it is no longer pending.

## Reconciliation

`reconcileExpiredOrders()` (previously `reconcilePendingRazorpayOrders`) runs from
`POST /api/internal/reconcile-payments` and from the admin payments page.

- It selects up to 50 orders: `status: 'pending'`, `paymentStatus: pending|failed`,
  and (`expiresAt <= now` OR a legacy prepaid order older than the window).
- For Razorpay orders it checks the gateway first and marks a captured payment paid.
- If the Razorpay lookup fails, the order is **not** cancelled. The next run retries.
- Paid orders are excluded by the query and by every atomic filter.

## Coupons

Coupon eligibility already ignored `cancelled` and `refunded` orders. Once the order
is cancelled by reconciliation, the customer can use the coupon again. The test
suite verifies this end to end.

## Database index

```js
OrderSchema.index({ status: 1, paymentStatus: 1, expiresAt: 1 })
```

This covers the reconciliation scan.

## Files changed

| File | Change |
|---|---|
| `src/backend/config/env.ts` | `getPrepaidOrderExpiryMs()` with clamping |
| `src/backend/payment/payment-service.ts` | prepaid `expiresAt`, `expireUnpaidOrder()`, `reconcileExpiredOrders()` |
| `src/backend/database/schemas/commerce.ts` | reconciliation index |
| `src/app/api/internal/reconcile-payments/route.ts` | new function name |
| `src/app/admin/dashboard/actions.ts` | new function name |
| `.env.example` | `PREPAID_ORDER_EXPIRY_HOURS` |
| `tests/stage9-order-lifecycle.test.ts` | expiry policy unit tests |
| `tests/integration-order-expiry.test.ts` | expiry, stock, concurrency, coupon, failure tests |

## Tests

| Case | Result |
|---|---|
| Prepaid order expires and stock returns | pass |
| Repeated reconciliation does not restore stock twice | pass |
| Concurrent reconciliation releases once | pass |
| Paid order is not cancelled | pass |
| Coupon is usable after expiry | pass |
| Legacy order without `expiresAt` expires | pass |
| Database failure keeps the order pending and retryable | pass |
| Expiry policy defaults and clamping | pass |

## Remaining risks

- A partial failure inside `releaseStockBatch` (some items released, then an error)
  restores the reservation flag, and the retry can release the successful items a
  second time. Full exactly-once release needs a replica-set transaction. Documented
  in the code review notes.
- Razorpay orders whose gateway check keeps failing are never cancelled. This is
  deliberate: cancelling a possibly-paid order is worse than holding stock.
- Coupon counting still includes unpaid orders until they expire (24 hours).

## Deployment notes

- Set `PREPAID_ORDER_EXPIRY_HOURS` if 24 hours is not the wanted policy.
- Run the reconciliation cron more often than the batch size implies: each run
  handles up to 50 orders.
- After deploying, the first reconciliation run will cancel legacy unpaid orders
  older than the window. Run it once manually and check the result.
