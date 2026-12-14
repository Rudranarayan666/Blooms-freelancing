# Bloom Blossom — API Contracts (`docs/API_CONTRACTS.md`)

Coordination contract between **Developer B (Backend & Admin)** and **Developer A (Customer Storefront)**.

## Conventions

- **Base URL:** Same origin (`/api/...`)
- **Content-Type:** `application/json` (except `POST /api/upload` which also supports `multipart/form-data`, and webhooks which verify raw request text)
- **Authentication:**
  - **Customer Session:** `bb_customer` `httpOnly` signed HMAC cookie created by `POST /api/auth/verify`.
  - **Admin Session:** `bb_admin` `httpOnly` signed HMAC cookie created via `/admin` Server Action login.
- **CSRF / Origin Guard:** All browser-facing mutation endpoints enforce `isAllowedOrigin(req)` (`Origin`/`Referer` host match + `Sec-Fetch-Site !== cross-site`).
- **Standard Error Shape:**
  ```json
  { "ok": false, "error": "Human-readable message", "code": "ERROR_CODE" }
  ```
  *(Legacy routes `/api/auth/*` and `/api/checkout` preserve top-level `{ error }` compatibility.)*

---

## 1. Health & Readiness

### `GET /api/health`
- **Auth:** Public
- **Response `200` (or `503` if DB unreachable):**
  ```json
  {
    "ok": true,
    "status": "healthy",
    "timestamp": "2026-12-06T18:30:00.000Z",
    "services": {
      "database": "connected",
      "cloudinary": "configured",
      "firebaseAuth": "configured",
      "razorpay": "configured",
      "shiprocket": "configured"
    }
  }
  ```

---

## 2. Customer Authentication

### `POST /api/auth/otp-preflight`
- **Auth:** Public (Rate limit: IP + phone-number cooldown `60s`)
- **Request:** `{ "phone": "9876543210", "turnstileToken": "..." }`
- **Response `200`:** `{ "ok": true, "provider": "firebase" | "indian-sms-fallback", "cooldownSeconds": 60 }`
- **Errors:** `400 INVALID_PHONE`, `403 ORIGIN_DENIED` / Turnstile failure, `429` cooldown/rate-limit with `Retry-After`.

### `POST /api/auth/verify`
- **Auth:** Public (Rate limit: `15 / 5m` per IP)
- **Request:** `{ "idToken": "<Firebase Phone OTP ID token (10..4096 chars)>", "firstName"?: string, "lastName"?: string, "email"?: string }`
- **Response `200`:** `{ "success": true, "needsOnboarding": boolean }` + sets `bb_customer` `httpOnly` cookie (`30d`). First-time users are not forced to enter a delivery address on signup.
- **Errors:** `400` invalid body, `401` invalid Firebase token, `403` origin mismatch, `429` rate limit.

### `POST /api/auth/logout`
- **Auth:** Public (`isAllowedOrigin`)
- **Response `200`:** `{ "success": true }` + clears `bb_customer`.

---

## 3. Catalog, Store Availability & Discovery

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
