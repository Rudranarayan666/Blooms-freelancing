# Change Request #1 — Partial / Split Payment Workflow (`docs/CHANGE_REQUEST_PARTIAL_PAYMENT.md`)

**Scope Classification:** Separate Commercial Change Request (excluded from original ₹43,000 prepaid scope).  
**Feature Flag State:** **OFF by default** (`SiteSettings.partialPaymentEnabled === false`).

---

## 1. Purpose & Business Rules

1. Per-product configuration (`Product.partialPaymentEnabled`, `Product.minAdvancePercent`) allows approved high-ticket items to accept an upfront online Razorpay portion while the customer settles the remaining balance directly with **Bloom Blossom** upon delivery/handover.
2. **Prohibited Misrepresentations:**
   - The offline balance is **never** collected through Shiprocket courier COD (`deliveryCollection` stays prepaid/non-COD in Shiprocket).
   - No customer-facing "Pay Remaining Balance Online" Razorpay button exists.
   - Reaching `delivered` order status does **not** automatically mark the remaining balance paid.

---

## 2. Implemented Technical Controls

- **Flag Gate (`src/shared/types/commerce.ts`, `src/backend/payment/partial-payment.ts`):**
  - When `SiteSettings.partialPaymentEnabled` is `false` (default), `calculateMixedCartPartialPayment()` forces `eligible: false`, `selectedOnlinePayable = totalAmount`, and `remainingBalance = 0` regardless of product settings or client inputs.
- **Mixed-Cart Calculation:**
  - Discounts allocate proportionally per line net amount before applying `minAdvancePercent` (items without `partialPaymentEnabled` require 100% upfront).
  - Delivery fee is included in minimum upfront payable unless a separate documented delivery-at-handover commercial sign-off is approved.
  - Client `requestedOnlineAmount` is strictly clamped server-side to `[minOnlinePayable, totalAmount]`.
- **Payment Ledger (`Order.paymentLedgerStatus`, `Order.collectionEntries[]`):**
  - Keeps payment state (`UNPAID` | `PARTIALLY_PAID` | `PAID`) strictly decoupled from fulfilment lifecycle (`Order.status`).
  - Records immutable entries per verified Razorpay capture and admin **Mark Balance Received** action (`recordOfflineBalanceCollectionAction`), blocking duplicate/over-collection beyond `remainingBalance` and logging actor identity in `AdminAuditLog`.
- **Customer & Admin Visibility:**
  - When enabled (`partialPaymentEnabled: true`), Checkout offers advance vs full payment selector; My Account Order Details displays Advance Paid, Remaining Balance Due to Bloom Blossom, and verified instalment receipts; Admin Order Console displays **Mark Balance Received** modal for `owner`/`admin`.

---

## 3. Pre-Activation Sign-Off Items (Must Be Confirmed Before Enabling Flag)

- [ ] Commercial CR fee approval recorded outside original ₹43,000 scope.
- [ ] Written owner sign-off confirming delivery-fee collection timing (upfront online vs handover) and minimum advance percentages per eligible product.
- [ ] Enable `partialPaymentEnabled` in Admin Settings (`owner` role only) after configuring eligible products.
