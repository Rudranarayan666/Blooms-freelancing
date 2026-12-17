# Bloom Blossom — API Contracts (`docs/API_CONTRACTS.md`)

Coordination contract between the **Standalone Render Backend (`src/server/router.ts`)** and **Static Cloudflare Pages Frontend (`out/`)**.

## Conventions

- **Base URL:** same-origin `/api/...` in the default single-domain setup (Cloudflare Pages Function proxies to Render via `BACKEND_ORIGIN`). Optional split-domain: set `NEXT_PUBLIC_API_BASE_URL=https://api.bloomblossom.in` on Cloudflare Pages.
- **Content-Type:** `application/json` (except `POST /api/upload` which also supports `multipart/form-data`, and webhooks which verify raw request text)
- **Credentials & CORS:** All frontend requests pass `credentials: 'include'`. Render returns `Access-Control-Allow-Origin: <allowlisted origin>` + `Access-Control-Allow-Credentials: true` + `Vary: Origin`.
- **Authentication:**
  - **Customer Session:** `bb_customer` `HttpOnly; SameSite=Lax; Secure` (in production) signed HMAC cookie issued by `POST /api/auth/otp/verify` or completed Google OIDC + Phone OTP link.
  - **Admin Session:** `bb_admin` `HttpOnly; SameSite=Strict; Secure` (in production) signed HMAC cookie issued by `POST /api/admin/login`.
- **CSRF / Origin Guard:** Browser-facing mutation routes enforce `isAllowedOrigin(req, { requireExplicitOrigin: true })`.
- **Standard Error Shape:**
  ```json
  { "ok": false, "error": "Human-readable message", "code": "ERROR_CODE" }
  ```

---

## 1. Health & Readiness

### `GET /health` | `GET /ready` | `GET /api/health`
- **Auth:** Public
- **Response `200` (or `503` if production DB unreachable):**
  ```json
  {
    "ok": true,
    "status": "healthy",
    "timestamp": "2026-12-18T00:00:00.000Z",
    "services": {
      "database": "connected"
    }
  }
  ```

---

## 2. Customer Authentication (MSG91 OTP + Google OIDC PKCE)

### `POST /api/auth/otp/send` & `POST /api/auth/otp/resend`
- **Auth:** Public (`isAllowedOrigin`, Turnstile verified server-side, per-phone/IP distributed rate limits & monthly SMS cap)
- **Request:** `{ "phone": "+919876543210", "turnstileToken": "...", "purpose"?: "login" | "google_link", "channel"?: "text" | "voice" }`
- **Response `200`:** `{ "ok": true, "challengeId": "...", "resendAfterSeconds": 60, "expiresInSeconds": 300 }` *(identical response for new vs existing accounts to prevent phone enumeration)*

### `POST /api/auth/otp/verify`
- **Auth:** Public (`isAllowedOrigin`, single-use challenge + atomic attempt lockout after 4 failures)
- **Request:** `{ "challengeId": "...", "phone": "+919876543210", "otp": "123456" }`
- **Response `200`:** `{ "ok": true, "isProfileComplete": boolean, "session": { "uid": "...", "phone": "+91...", "name": "..." } }` + sets `bb_customer` `HttpOnly` cookie (14 days).

### `GET /api/auth/google/start` & `GET /api/auth/google/callback`
- **Auth:** Public OIDC Authorization Code Flow with PKCE + `state` + `nonce` cookie (`bb_oauth_tx`).
- Existing verified Google users log in immediately (`bb_customer` set); first-time Google users receive temporary `bb_google_pending` link token and are redirected to complete Phone OTP before receiving a customer session.

### `GET / POST /api/auth/google/pending`
- Fetches or clears pending unlinked Google profile summary during onboarding.

### `POST /api/auth/logout` & `POST /api/auth/logout-all`
- **Auth:** Customer (`logout-all` increments `sessionVersion`/`tokenVersion` + revokes `bb_customer` subject)
- **Response `200`:** `{ "ok": true }` + clears `bb_customer`.

---

## 3. Catalog, Export, Store Availability & Discovery

### `GET /api/catalog/export`
- **Auth:** Public (used during Cloudflare Pages build via `CATALOG_BUILD_API_URL` and by client static fallbacks)
- **Response `200`:** `{ "ok": true, "products": Product[], "categories": Category[], "hampers": HamperConfig[], "siteContent": SiteContent, "settings": PublicStoreSettings }` *(strictly excludes `costPrice` and private credentials)*.

### `GET /api/store-status`
- **Auth:** Public (`Cache-Control: no-store`)
- **Response `200`:** `{ "ok": true, "storeMode": "NORMAL" | "PAUSE_NEW_ORDERS" | "MAINTENANCE_MODE", "maintenanceMessage": string, "storeModeReason": string, "partialPaymentEnabled": boolean }`

### `GET /api/catalog`
- **Auth:** Public
- **Query Params:**
  - `q` (string, max 100)
  - `category` (category slug)
  - `occasion`: `birthday` | `anniversary` | `wedding` | `celebration` | `just-because`
  - `budget`: `under-899` | `900-1499` | `1500-plus` | `any` (default `any`)
  - `minPrice` / `maxPrice` (numeric INR bounds)
  - `age`: `all` | `new` | `older` (`new` = 30-day arrivals or `new-arrival`/`new` tag)
  - `trending`: `true` | `false` (live fast-selling velocity `>= 3` units / 14d or `'trending'` tag/category)
  - `sort`: `featured` | `trending` | `newest` | `oldest` | `price-asc` | `price-desc` (default `featured`)
  - `inStockOnly`: `true` | `false`
  - `shippingType`: `local-fresh` | `pan-india`
  - `page` (int >= 1, default `1`), `limit` (1..50, default `20`)
- **Response `200`:**
  ```json
  {
    "ok": true,
    "products": [/* Product[] (costPrice stripped) */],
    "categories": [/* Category[] */],
    "pagination": { "total": 18, "page": 1, "limit": 20, "totalPages": 1 }
  }
  ```
- **Errors:** `400 VALIDATION_ERROR`

### `GET /api/catalog/[slug]`
- **Auth:** Public
- **Response `200`:** `{ "ok": true, "product": Product, "related": Product[], "reviews": ApprovedReview[] }`
- **Errors:** `404 PRODUCT_NOT_FOUND`

### `GET / POST /api/customer/personalisation`
- **Auth:** Customer session (`bb_customer`) required (`GET` returns stored `browsingHistory` capped at 16 recent items / 30d; unauthenticated requests receive `200 { ok: true, history: [] }`).
- **`POST` Request:** `{ "slug": "<product-slug>", "category": "<optional-category-slug>" }`

---

## 4. Custom Hamper Engine

### `GET /api/hampers`
- **Auth:** Public
- **Response `200`:** `{ "ok": true, "configs": HamperConfig[], "bases": Product[], "addons": Product[] }`

### `POST /api/hampers/calculate`
- **Auth:** Public (Rate limit: `40 / 5m` per IP)
- **Request:**
  ```json
  {
    "configSlug": "signature-custom-hamper",
    "baseSlug": "mini-premium-girls-hamper",
    "addons": [{ "slug": "single-red-rose", "qty": 2 }],
    "quantity": 1,
    "personalisation": {
      "giftNote": "Happy Birthday!",
      "recipientName": "Ayesha",
      "senderName": "Rohan"
    },
    "substitutionPreference": "confirm-whatsapp"
  }
  ```
- **Response `200`:**
  ```json
  {
    "ok": true,
    "quote": {
      "configSlug": "signature-custom-hamper",
      "baseSlug": "mini-premium-girls-hamper",
      "baseName": "Mini Premium Girl's Hamper",
      "basePrice": 1099,
      "addons": [{ "slug": "single-red-rose", "name": "Single Red Rose", "quantity": 2, "unitPrice": 149, "lineTotal": 298 }],
      "addonsSubtotal": 298,
      "packagingFee": 0,
      "bundleDiscount": 0,
      "unitPrice": 1397,
      "quantity": 1,
      "totalPrice": 1397,
      "hamperDetails": { "...": "..." },
      "personalisation": { "...": "..." },
      "substitutionPreference": "confirm-whatsapp"
    }
  }
  ```
- **Business Rules:** Recomputes all prices strictly from DB. Rejects duplicate base as addon (`400 INVALID_ADDON`), enforces `maxAddons` (`400 MAX_ADDONS_EXCEEDED`), enforces tracked stock (`409 INSUFFICIENT_STOCK` / `OUT_OF_STOCK`).

---

## 5. Cart, Wishlist & Pricing Quote

### `GET /api/cart` | `PUT /api/cart` | `DELETE /api/cart`
- **Auth:** Customer session required (`401`)
- **`PUT` Request (`64KB` max):**
  ```json
  {
    "items": [{
      "slug": "mini-premium-girls-hamper",
      "qty": 1,
      "itemType": "standard",
      "hamperConfigSlug": "signature-custom-hamper",
      "addonSlugs": [{ "slug": "single-red-rose", "qty": 1 }],
      "personalisation": { "giftNote": "...", "recipientName": "...", "senderName": "..." },
      "substitutionPreference": "confirm-whatsapp"
    }],
    "giftNote": "Optional note",
    "substitutionPreference": "confirm-whatsapp",
    "couponCode": "BLOOM10"
  }
  ```
- **Response `200`:** `{ "ok": true, "cart": { "items": [...], "giftNote": "...", "substitutionPreference": "...", "couponCode": "...", "hydrated": Product[] } }`

### `POST /api/cart/quote`
- **Auth:** Optional customer session (required for per-customer coupon limits)
- **Request:** `{ "items": CartSyncItem[], "pincode": "400612", "couponCode": "BLOOM10" }`
- **Response `200`:**
  ```json
  {
    "ok": true,
    "quote": {
      "items": [/* HydratedCartLine[] */],
      "subtotal": 1397,
      "discountAmount": 140,
      "couponCode": "BLOOM10",
      "shippingZone": "local-mumbai-thane",
      "shippingFee": 0,
      "deliveryCompatible": true,
      "incompatibleProducts": [],
      "totalAmount": 1257,
      "partialPayment": {
        "featureEnabled": false,
        "eligible": false,
        "totalAmount": 1257,
        "minOnlinePayable": 1257,
        "maxOnlinePayable": 1257,
        "selectedOnlinePayable": 1257,
        "remainingBalance": 0
      },
      "currency": "INR"
    }
  }
  ```
- **Business Rules:** Fresh flower items (`real`, `single-rose`, `cake` / `shippingType: local-fresh`) return `deliveryCompatible: false` when `pincode` is outside Mumbai/Thane prefixes (`400`, `401`, `421`). Partial payment stays strictly inactive (`eligible: false`) unless `SiteSettings.partialPaymentEnabled === true`.

### `GET /api/wishlist` | `PUT /api/wishlist` | `POST /api/wishlist/toggle`
- **Auth:** Customer session required (`401`)
- **`PUT` Request:** `{ "slugs": ["single-red-rose"] }`
- **`POST /toggle` Request:** `{ "slug": "single-red-rose" }`
- **Response `200`:** `{ "ok": true, "wishlist": { "added"?: true, "slugs": [...], "products": Product[] } }`

---

## 6. Checkout & Razorpay Prepaid Payments (NO COD)

### `POST /api/checkout`
- **Auth:** Customer session required (`401`), Rate limit `10 / 5m` per `uid+ip`
- **Store Mode Guard:** Returns `503 STORE_ORDERS_PAUSED` / `STORE_MAINTENANCE` when `SiteSettings.storeMode !== 'NORMAL'`.
- **Request:**
  ```json
  {
    "items": [{ "slug": "mini-premium-girls-hamper", "qty": 1, "itemType": "standard" }],
    "customer": {
      "name": "Ayesha Khan",
      "address": "104 Halima Apt, Kismat Colony",
      "addressLine2": "2nd Floor",
      "landmark": "Near Gazi Tower",
      "city": "Thane",
      "state": "Maharashtra",
      "pincode": "400612",
      "deliveryInstructions": "Call on arrival",
      "notes": "Evening delivery"
    },
    "couponCode": "BLOOM10",
    "idempotencyKey": "chk_uuid_here",
    "personalisation": { "giftNote": "Happy Birthday!", "recipientName": "Ayesha", "senderName": "Rohan" },
    "substitutionPreference": "confirm-whatsapp",
    "paymentMethod": "razorpay",
    "requestedOnlineAmount": 1099
  }
  ```
- **Response `200`:**
  ```json
  {
    "ok": true,
    "orderNumber": "BB1234567890",
    "subtotal": 1099,
    "discountAmount": 0,
    "shippingFee": 0,
    "totalAmount": 1099,
    "paymentMethod": "razorpay",
    "razorpay": {
      "keyId": "rzp_live_...",
      "orderId": "order_...",
      "amountPaise": 109900,
      "currency": "INR"
    }
  }
  ```
- **Errors:**
  - `400` if `paymentMethod` is `cod` / `cash` / `cash-on-delivery` ("Prepaid orders only")
  - `400 DELIVERY_ZONE_INCOMPATIBLE` if fresh flowers ordered for non-Mumbai/Thane pincode
  - `400 INVALID_COUPON`
  - `409 OUT_OF_STOCK` / `INSUFFICIENT_STOCK` (atomic conditional decrement)
  - `503` if production DB disconnected OR `storeMode` is paused/maintenance

### `POST /api/payments/razorpay/order`
- **Auth:** Customer session required (`401`)
- **Request:** `{ "orderNumber": "BB1234567890" }`
- **Response `200`:** `{ "ok": true, "razorpay": { "orderNumber": "...", "keyId": "...", "orderId": "order_...", "amountPaise": 109900, "currency": "INR" } }`
- **Errors:** `404 ORDER_NOT_FOUND`, `409 ALREADY_PAID`, `503 RAZORPAY_NOT_CONFIGURED`

### `POST /api/payments/razorpay/verify`
- **Auth:** Customer session required (`401`)
- **Request:**
  ```json
  {
    "orderNumber": "BB1234567890",
    "razorpay_order_id": "order_...",
    "razorpay_payment_id": "pay_...",
    "razorpay_signature": "<hex hmac>"
  }
  ```
- **Response `200`:** `{ "ok": true, "verified": true, "alreadyPaid": false, "order": Order }`
- **Business Rules:** Verifies HMAC-SHA256 (`order_id|payment_id`), verifies live payment amount & status via Razorpay REST API, marks order `confirmed` + `paymentStatus: 'paid'`, increments coupon `usedCount`, clears customer cart.

### `POST /api/webhooks/razorpay`
- **Auth:** Razorpay `x-razorpay-signature` HMAC-SHA256 using `RAZORPAY_WEBHOOK_SECRET`
- **Deduplication:** `x-razorpay-event-id` / body SHA-256 stored in unique index `(provider, eventId)`. Duplicate events return `200 { "ok": true, "duplicate": true }`.
- **Handled Events:** `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`.

---

## 7. Shipping & Tracking (Controlled Dispatch)

### `GET /api/shipping/serviceability?pincode=400612&weightGrams=500`
- **Auth:** Public (Rate limit `30 / 5m`)
- **Response `200`:** `{ "ok": true, "serviceability": { "pincode": "400612", "zone": "local-mumbai-thane", "freshFlowersAvailable": true, "panIndiaAvailable": true, "serviceable": true, "estimatedDays": "1–2 days", "shippingFee": 79, "freeShippingThreshold": 999, "couriers": [...] } }`

### `GET /api/orders/[orderNumber]/tracking` (and `/api/orders/[orderNumber]/track` alias)
- **Auth:** Customer session required (`401`, ownership enforced)
- **Response `200`:** `{ "ok": true, "tracking": { "orderNumber": "...", "orderStatus": "...", "shipmentStatus": "...", "awbCode": "...", "courierName": "...", "trackingUrl": "...", "trackingEvents": [...], "statusHistory": [...] } }`

### `POST /api/webhooks/shiprocket`
- **Auth:** `x-api-key` header matched via `timingSafeEqual` against `SHIPROCKET_WEBHOOK_TOKEN`.
- **Business Rules:** Deduplicates via `WebhookEventModel`, updates `Shipment` and `Order` tracking/delivery status without auto-creating unapproved shipments.

---

## 8. Customer Account, Orders, Reviews, Upload & Engagement

### `GET / PATCH /api/customer/profile`
- **Auth:** Customer session (`401`)
- **`PATCH` Request:** `{ "name": "Ayesha Khan", "email": "ayesha@example.com" }`

### `GET / POST /api/customer/addresses` & `PATCH / DELETE /api/customer/addresses/[id]`
- **Auth:** Customer session (`401`)
- **`POST` Request:** `{ "label": "Home", "recipientName": "...", "recipientPhone": "9876543210", "address": "...", "landmark": "...", "city": "Thane", "state": "Maharashtra", "pincode": "400612", "isDefault": true }`

### `GET /api/orders` & `GET /api/orders/[orderNumber]`
- **Auth:** Customer session (`401`, strictly scoped to customer `uid`/`phone`)

### `POST /api/orders/[orderNumber]/reorder`
- **Auth:** Customer session (`401`, ownership enforced)
- **Response `200`:** `{ "ok": true, "availableItems": [...], "unavailableItems": [...] }` (re-checked against live DB prices & stock).

### `POST /api/orders/[orderNumber]/substitution`
- **Auth:** Customer session (`401`)
- **Request:** `{ "approved": true, "note": "Pink roses are fine" }`

### `GET / POST /api/reviews`
- **`GET ?productSlug=...`:** Public approved reviews + `{ average, count }`.
- **`POST`:** Customer session (`401`), Rate limit `10 / 15m`, verifies `productSlug`, checks verified purchase, enforces Cloudinary URLs (`https://res.cloudinary.com/...`) only.

### `POST / DELETE /api/newsletter`
- **Auth:** Public (`isAllowedOrigin`, Rate limit `10 / 5m`)
- **`POST` Request:** `{ "contact": "user@example.com", "channel": "email", "name": "...", "source": "footer" }` (supports `channel: "whatsapp"` with 10-digit Indian phone).

### `POST /api/contact`
- **Auth:** Public (`isAllowedOrigin`, Rate limit `10 / 10m`)
- **Request:** `{ "name": "...", "phone": "9876543210", "email": "...", "message": "...", "channel": "whatsapp" }`
- **Response `201`:** `{ "ok": true, "inquiryId": "...", "whatsappUrl": "https://wa.me/..." }`

### `POST /api/upload`
- **Auth:**
  - `purpose: "review"` → Customer session required (`401`), Rate limit `10 / 5m`
  - `purpose: "product" | "category" | "banner"` → Admin session required (`401`)
- **Validation:** Multipart `file` or JSON `{ purpose, dataUrl }`; enforces binary magic-byte header validation (JPEG, PNG, WebP only) and `<= 5MB`.
- **Response `200`:** `{ "ok": true, "url": "https://res.cloudinary.com/...", "publicId": "..." }`

### `GET /api/store-config`
- **Auth:** Public (`Cache-Control: no-store`)
- **Response `200`:** `{ "deliveryFee": 79, "freeDeliveryAbove": 999, "contactPhone": "...", "catalogBySlug": { ... } }`

### `POST /api/account/profile` & `POST / DELETE /api/account/delete`
- **Auth:** Customer session (`401`), CSRF origin check (`403`), distributed rate limiting.
- **`POST /api/account/profile`:** Upserts customer display name and up to 5 saved addresses.
- **`POST / DELETE /api/account/delete`:** Deletes customer `UserModel`, `CartModel`, `WishlistModel`, scrubs personal PII from `OrderModel`/`ReviewModel`, and clears `bb_customer`.

---

## 9. Admin Auth & Operations API (`/api/admin/*`)

All `/api/admin/*` endpoints (except `/api/admin/login`, `/api/admin/logout`, `/api/admin/session`) require an active `bb_admin` session cookie and enforce role-based access (`owner`, `admin`, `staff`), returning `401` when unauthenticated and `X-Robots-Tag: noindex, nofollow, noarchive` + `Cache-Control: no-store`.

- **Session:**
  - `POST /api/admin/login` (bcrypt + rate-limited) -> sets `bb_admin` `HttpOnly; SameSite=Strict` cookie
  - `POST /api/admin/logout`
  - `GET /api/admin/session`
  - `GET /api/admin/dashboard` (KPI summary, 14-day analytics, orders, products, categories, hampers, coupons, reviews, audit logs, security/SMS alerts)
- **Catalog, Categories & Inventory (triggers backend TTL invalidation + 20s debounced `CLOUDFLARE_DEPLOY_HOOK_URL`):**
  - `GET /api/admin/products`, `POST /api/admin/products`, `PATCH /api/admin/products/:slug`, `POST /api/admin/products/:slug/clone`, `DELETE /api/admin/products/:slug`
  - `POST /api/admin/inventory`
  - `GET /api/admin/categories`, `POST /api/admin/categories`, `POST /api/admin/categories/reorder`, `DELETE /api/admin/categories/:slug`
  - `GET /api/admin/hampers`, `POST /api/admin/hampers`, `DELETE /api/admin/hampers/:slug`
  - `GET /api/admin/content`, `PUT /api/admin/content`, `POST /api/admin/seed`, `POST /api/admin/catalog/rebuild`
- **Orders, Shipments, Payments & Coupons:**
  - `GET /api/admin/orders`, `PATCH /api/admin/orders/:orderNumber/status`, `POST /api/admin/orders/:orderNumber/paid`, `DELETE /api/admin/orders/:orderNumber`
  - `POST /api/admin/orders/:orderNumber/fulfillment`, `POST /api/admin/orders/:orderNumber/shiprocket`, `POST /api/admin/orders/:orderNumber/tracking-sync`, `POST /api/admin/orders/:orderNumber/dispatch-approve`, `POST /api/admin/orders/:orderNumber/balance`
  - `GET /api/admin/shipments`, `POST /api/admin/shipments/:orderNumber/dispatch`, `POST /api/admin/shipments/:orderNumber/sync`, `POST /api/admin/shipments/:orderNumber/cancel`
  - `GET /api/admin/payments`, `POST /api/admin/payments/:orderNumber/refund`, `POST /api/admin/payments/reconcile`
  - `GET /api/admin/coupons`, `POST /api/admin/coupons`, `PATCH /api/admin/coupons/:code`, `DELETE /api/admin/coupons/:code`
- **Customers, Reviews & Settings (`owner` role where restricted):**
  - `GET /api/admin/customers`, `PATCH /api/admin/customers/:uid/block`
  - `GET /api/admin/reviews`, `PATCH /api/admin/reviews/:id`, `DELETE /api/admin/reviews/:id`
  - `GET /api/admin/settings`, `PUT /api/admin/settings`, `POST /api/admin/users`, `PATCH /api/admin/users/:username`
