# Bloom Blossom — Security Implementation Reference (`docs/SECURITY_IMPLEMENTATION.md`)

## 1. Authentication & Session Lifecycle
- **Customer Auth (`src/app/api/auth/verify/route.ts`, `src/backend/auth/firebase-admin.ts`, `src/backend/auth/customer-auth.ts`)**:
  - Verifies Firebase Phone OTP ID tokens via `getAuth(app).verifyIdToken(idToken, true)` (enforcing upstream revocation).
  - Enforces single-use Firebase token replay protection (`RevokedTokenModel` key `fb:<sha256>`).
  - Binds customer identity (`uid`, verified `phone`) into `bb_customer` HMAC-SHA256 `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookie with `14`-day lifetime, mandatory `jti`, and domain-derived secret (`CUSTOMER_SESSION_SECRET` or `deriveDomainSecret(SESSION_SECRET)`).
  - `getCustomerSession()` fails closed in production if DB is disabled/unreachable, rejects revoked `jti`, rejects `RevokedSubjectModel` deleted/migrated tombstones, rejects blocked users (`isBlocked`), and checks `tokenVersion`.
- **Admin Auth (`src/app/admin/actions.ts`, `src/backend/auth/admin-auth.ts`, `src/backend/auth/admin-token.ts`)**:
  - Uses `bcryptjs.compareSync` against `ADMIN_PASSWORD_HASH`; fails closed when hash unset.
  - Enforces pre-hash dual distributed IP windows (`5 req / 5 min`, `12 req / 30 min`).
  - Rotates admin sessions on re-login (revoking previous `jti`), sets `bb_admin` (`HttpOnly`, `SameSite=Strict`, `Secure` prod, `8h` TTL), and checks `RevokedTokenModel` via `isAuthenticated()` across all admin pages, Server Actions, and `/api/upload`.

## 2. CSRF, Rate Limiting, Input & Bot Defense
- **Origin Guard (`src/backend/security/request-guards.ts`)**:
  - Rejects `sec-fetch-site` values outside `same-origin` / `none`, rejects `Origin: null`, ignores `x-forwarded-host` unless trusted proxy flags (`VERCEL=1`, `CLOUDFLARE_PROXY_ENABLED=true`, `TRUST_X_FORWARDED_HOST=true`) are set, and enforces explicit `Origin`/`Referer` match (`requireExplicitOrigin: true`) across auth, checkout, payments, cart, wishlist, customer, account, contact, newsletter, upload, reviews, and hamper calculation routes.
- **Distributed Rate Limiting (`src/backend/security/rate-limit.ts`)**:
  - Atomic fixed-window counter backed by MongoDB TTL collection `RateLimitModel`.
  - `getClientIp()` trusts forwarding headers strictly when configured proxy env flags (`CLOUDFLARE_PROXY_ENABLED`, `VERCEL`, `TRUST_X_REAL_IP`) are active.
- **Bot & Input Validation (`src/backend/security/turnstile.ts`, `src/backend/validation/schemas.ts`)**:
  - All JSON APIs parse bounded payloads (`readBoundedJson`) via strict Zod schemas blocking NoSQL operator objects and validating slugs/orderNumbers/coupons/Razorpay IDs.
  - Contact & newsletter routes enforce honeypot checks, IP rate limits, and optional Cloudflare Turnstile verification (`TURNSTILE_SECRET_KEY`).

## 3. Payment, Coupon, Hamper & Inventory Integrity
- **Server-Authoritative Totals & Hampers (`src/backend/catalog/pricing-service.ts`, `src/backend/catalog/hamper-service.ts`, `src/backend/orders/cart-wishlist-service.ts`)**:
  - Product prices, coupon discounts, zone eligibility (`local-fresh` Mumbai/Thane check), shipping fees, and custom hamper bundle discounts (`totalAddonUnits >= 1` required) are computed strictly on the server.
  - Coupon global & per-customer counts account for active unexpired pending reservations and release atomically upon expiry, cancellation, or unpaid deletion.
- **Prepaid-Only Razorpay Processing (`src/backend/payment/payment-service.ts`, `src/backend/payment/razorpay.ts`)**:
  - COD is forbidden at schema and service layers; `prepaid-whatsapp` is blocked whenever Razorpay keys are active unless `ALLOW_WHATSAPP_PREPAID=true`.
  - Signature and raw-body webhook HMAC-SHA256 verification use `timingSafeEqual`; `WebhookEventModel` uses `'processing'` -> `'processed'`/`'failed'` atomic deduplication; `payment.authorized` validates order, `INR`, and exact paise BEFORE capture; reconciliation (`reconcileExpiredOrders`) uses per-order locks; refunds enforce `refundRequestSchema`, `refundInProgress` locks, and atomic stock release claims.
- **Controlled Shiprocket Dispatch (`src/backend/shipping/shipment-service.ts`)**:
  - Requires `dispatchApproved` and `paymentStatus === 'paid'`; uses atomic `dispatchInProgress` lock to prevent duplicate AWB creation; enforces monotonic forward carrier transitions and fail-closed `x-api-key` webhook validation.

## 4. Media, Database & Security Headers
- **Media (`src/backend/media/cloudinary.ts`, `src/app/api/upload/route.ts`)**: Magic-byte validation (JPG/PNG/WebP), 5MB limit, bounded streaming multipart parser (8MB), image header dimension caps (`8000px` / `40MP`), review upload folder isolation (`bloom-blossom/reviews/`), sibling image ref-checks on product delete.
- **Headers (`next.config.mjs`)**: CSP (`object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`, optional `CSP_REPORT_ONLY=true`), `HSTS` in prod, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `no-store`/`noindex` on `/admin`, `/account`, `/checkout`, and private APIs.
- **Database (`src/backend/database/*`)**: `maxPoolSize: 15`, startup unique index enforcement (`indexes.ts`), TTL cleanup on `RateLimit`, `RevokedToken`, `RevokedSubject`, `WebhookEvent` (90d), `Cart` (90d), `AdminAuditLog` (180d), plus full PII scrub & session tombstone on account deletion.
