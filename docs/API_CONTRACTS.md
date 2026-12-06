# Bloom Blossom — API Contracts & Server Action Reference

All browser-mutating JSON routes enforce:
1. Same-origin validation (`isAllowedOrigin`) checking `sec-fetch-site`, `host`, `x-forwarded-host` (Render/Cloudflare), `origin`, and `referer`.
2. Fixed-window IP/user rate limiting (`src/server/security/rate-limit.ts` prioritizing Cloudflare's `cf-connecting-ip`).
3. Zod schema validation (`src/server/validation/schemas.ts`).

---

## 1. Public & Health Endpoints

### `GET /api/health`
- **Auth:** Public (no sensitive data returned; `Cache-Control: no-store`).
- **Response (`200`):** `{ ok: true, db: "connected" | "disabled", timestamp }`
- **Response (`503`):** `{ ok: false, db: "connecting" | "error", timestamp }`

### `GET /api/store-config`
- **Auth:** Public.
- **Response (`200`):** Public non-secret runtime flags and studio delivery thresholds (`deliveryFee`, `freeDeliveryAbove`, Firebase/Razorpay enabled booleans).

### `GET /api/reviews?slug=<productSlug>`
- **Auth:** Public.
- **Response (`200`):** `{ reviews: ProductReview[] }` (strictly returns `status === 'approved'` reviews only).

---

## 2. Customer Authenticated Endpoints (`bb_customer` HttpOnly Cookie)

### `POST /api/auth/verify`
- **Input:** `{ idToken: string }` (Firebase Phone Auth ID token).
- **Side Effect:** Sets signed `HttpOnly` cookie `bb_customer` containing `{ uid, phone }`.

### `POST /api/auth/logout`
- **Side Effect:** Clears `bb_customer` session cookie.

### `POST /api/account/profile`
- **Auth:** Customer session (`401` if unauthenticated).
- **Input:** `{ name: string, addresses: Array<{ label, address, city, pincode }> }` (max 5 addresses).
- **Response:** `{ ok: true }`.

### `POST /api/account/delete` & `DELETE /api/account/delete`
- **Auth:** Customer session + `isAllowedOrigin` + rate-limit `3/hr`.
- **Side Effect:** Deletes customer profile document (`UserModel`), scrubs customer PII (`name`, `phone`, `address`, `notes`, `uid`) from `OrderModel`, clears `bb_customer`.
- **Response (`200`):** `{ ok: true, message, anonymizedOrders }`.

### `POST /api/reviews`
- **Auth:** Customer session + `isAllowedOrigin` + rate-limit `10 / 15m`.
- **Input:** `{ productSlug, customerName, rating (1..5), title?, comment (8..1000 chars), imageUrl? }`
- **Behavior:** Server verifies `verifiedPurchase` against paid/delivered `OrderModel` records and saves review with `status: 'pending'` for Admin moderation.

### `GET /api/orders/[orderNumber]/track`
- **Auth:** Customer session (`401` if missing) + customer ownership verification (`customer.uid` or verified phone).
- **Behavior:** Reads order dispatch details and, when `isShiprocketEnabled()` and `awbCode` or `shiprocketShipmentId` is present, refreshes live tracking checkpoints from Shiprocket API.

---

## 3. Checkout & Razorpay Prepaid Payment Endpoints

### `POST /api/checkout`
- **Auth:** Customer session (`401` if unauthenticated).
- **Input:** `{ items: Array<{ slug, qty }>, customer: { name, address, city, pincode, notes? } }`
- **Behavior:** Recomputes all item prices & delivery fees strictly on the server via `verifyAndPriceCartItems`, atomically reserves tracked inventory (`reserveTrackedStock`), creates pending prepaid order, and saves customer address.

### `POST /api/payments/razorpay/order`
- **Auth:** Customer session (`401` if unauthenticated).
- **Behavior:** Server verifies cart prices/stock, creates an INR Razorpay order for exact server `totalAmount * 100` paise, persists pending `OrderModel` with `razorpayOrderId`, returns `{ orderNumber, razorpayOrderId, amount, currency, keyId }`.

### `POST /api/payments/razorpay/verify`
- **Auth:** Customer session + HMAC SHA-256 verification (`RAZORPAY_KEY_SECRET`).
- **Behavior:** Atomically transitions `paymentStatus` from non-paid to `paid`, moves status `pending -> confirmed`, decrements stock once cleanly.

### `POST /api/webhooks/razorpay`
- **Auth:** Validated via `x-razorpay-signature` (`RAZORPAY_WEBHOOK_SECRET`).
- **Events Handled:** `payment.captured` (with server amount check + idempotent stock lock), `payment.failed`, `refund.processed`.

---

## 4. Admin Server Actions (`src/app/admin/dashboard/actions.ts`)

Every action calls `ensureAdmin()` (`bb_admin` HMAC session cookie) before mutating data:
- **Catalog:** `saveProduct`, `quickUpdateProduct`, `deleteProduct`, `cloneProduct`, `saveCategory`, `deleteCategory`, `reorderCategories`, `runSeed`.
- **Orders & Agreed Shiprocket:** `updateOrderStatus`, `markOrderPaid`, `updateOrderFulfillment`, `pushOrderToShiprocket`, `syncOrderShiprocketTracking`, `deleteOrder`.
- **Reviews Moderation:** `moderateReview` (`approved` / `rejected` / `pending`), `deleteReview`.
- **Store Content & Config:** `saveSiteContent`, `saveSettings`.
