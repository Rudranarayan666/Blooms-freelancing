# Bloom Blossom — Production Security & Architecture Audit

## 1. Repository Overview

Bloom Blossom is a boutique e-commerce platform built as a TypeScript/Next.js 16 modular monolith (`src/app`, `src/frontend`, `src/backend`, `src/shared`) backed by MongoDB Atlas (Mongoose), Firebase Phone OTP authentication, Cloudinary media storage, Razorpay prepaid checkout, and agreed manual-dispatch Shiprocket integration.

**Audited Baseline Commit:** `f593c82` (`main`)

---

## 2. Architecture & Technology Stack Verified

| Layer | Technology | Implementation Summary |
|---|---|---|
| Frontend | Next.js 16.4.6 App Router, React 19, Tailwind CSS v4, shadcn/ui + Base UI | Server Components load catalog/reviews/content; Client contexts (`CartProvider`, `WishlistProvider`, `CookieConsentManager`) handle interactive cart/wishlist & consent-gated Cloudflare analytics. |
| Backend | Next.js Route Handlers (`src/app/api/*`) & Server Actions (`src/app/admin/actions.ts`, `src/app/admin/dashboard/actions.ts`) | Isolated `'server-only'` business services (`src/backend/*`) with Zod schema validation (`src/backend/validation/schemas.ts`). |
| Database | MongoDB Atlas / Mongoose 9 (`src/backend/database/*`) | Dedicated schemas (`catalog.ts`, `commerce.ts`, `customer.ts`, `operations.ts`) with TTL indexes (`RateLimit`, `RevokedToken`, `WebhookEvent`), partial unique idempotency index on `Order`, and optional replica-set transaction wrapper (`withOptionalTransaction`). |
| Auth & Sessions | Firebase Phone OTP (`firebase-admin` token verification) + HMAC-SHA256 signed `HttpOnly` cookies (`bb_customer`, `bb_admin`) + `bcryptjs` | Signed cookies embed unique `jti` (`randomUUID()`) backed by `RevokedTokenModel` revocation checks and `UserModel.isBlocked` enforcement. |
| Payments | Razorpay (`src/backend/payment/razorpay.ts`, `payment-service.ts`) | Server-side cart/hamper/coupon/shipping calculation (`priceCartItems`), HMAC-SHA256 verification for payment callbacks and webhooks, idempotent capture, and `/api/internal/reconcile-payments`. |
| Shipping | Shiprocket (`src/backend/shipping/shiprocket.ts`, `shipment-service.ts`) | Manual-dispatch gated (`dispatchApproved` required; no automated driver/fleet dispatch), single-flight auth mutex, webhook token validation (`safeCompareStrings`). |
| Media | Cloudinary (`src/backend/media/cloudinary.ts`, `src/app/api/upload/route.ts`) | Magic-byte binary validation (JPEG/PNG/WebP up to 5MB), folder/purpose enforcement, and asset cleanup on product deletion. |
| Infrastructure / CI | Render (app server) + Cloudflare (DNS/CDN/TLS) + MongoDB Atlas + GitHub Actions | `.github/workflows/ci.yml` on Node 24 (`npm ci`, ESLint, `tsc`, unit/integration suite, `npm audit --audit-level=critical`, `next build`). |

---

## 3. Audit Findings

### High Severity
1. **SEC-01 — Rate-Limit Bypass via Spoofable `CF-Connecting-IP` & Leftmost `X-Forwarded-For` (`src/backend/security/rate-limit.ts`)**
   - `getClientIp()` prioritized `cf-connecting-ip` unconditionally and selected the leftmost token of `x-forwarded-for`. An attacker hitting the origin directly could rotate headers per request to bypass all rate limits.
2. **SEC-02 — Unauthenticated Arbitrary Newsletter Unsubscribe & Bot Form Abuse (`src/app/api/newsletter/route.ts`, `src/app/api/contact/route.ts`)**
   - `DELETE /api/newsletter` lacked customer authentication, ownership checks, and rate limiting, permitting arbitrary third-party unsubscribes. Both `POST /api/newsletter` and `POST /api/contact` accepted headerless requests and lacked anti-bot honeypot checks.
3. **SEC-03 — Public Firebase UID Exposure in Product Reviews (`src/backend/customers/engagement-service.ts`)**
   - `getApprovedReviewsForProduct()` returned `uid` in `ReviewRecord` objects passed into SSR props and `GET /api/reviews`, exposing internal account identifiers to scrapers.
4. **PAY-01 — Uncaptured `authorized` Razorpay Payments Treated as Captured (`src/backend/payment/payment-service.ts`)**
   - `verifyAndCaptureRazorpayPayment()` accepted `authorized` payments without settlement or strict INR currency verification, risking premature confirmation if auto-capture failed or voided.
5. **PAY-02 — Concurrent Double-Refund Race (`src/backend/payment/payment-service.ts`, `src/backend/database/schemas/commerce.ts`)**
   - `issueOrderRefund()` performed a read-then-call pattern against Razorpay without an atomic payment lock, allowing simultaneous admin requests to trigger duplicate Razorpay refunds.

### Medium Severity
6. **SEC-04 — Unthrottled Public Endpoints & Unvalidated Slug/Order Parameters (`src/app/api/hampers/route.ts`, `src/app/api/catalog/[slug]/route.ts`, `src/app/api/reviews/route.ts`, `src/app/api/store-config/route.ts`, `src/app/api/orders/[orderNumber]/*`)**
   - `GET /api/hampers`, `GET /api/catalog/[slug]`, and `GET /api/reviews` lacked rate limits; `GET /api/store-config` used process-local memory rate limiting; public slug/orderNumber parameters lacked strict character/length validation; `/api/upload` and customer mutations lacked `requireExplicitOrigin: true`.
7. **SEC-05 — Admin Brute-Force Distributed Circuit Breaker & Internal Error Leakage (`src/app/admin/actions.ts`, `src/app/admin/dashboard/actions.ts`)**
   - Admin login only enforced per-IP limits; `errMsg()` in dashboard actions leaked raw `Error.message` strings (including internal Mongoose errors) instead of gating to `AppError`.
8. **BOT-01 — Pending-Order Inventory Hoarding & Webhook Flood Resilience (`src/backend/payment/payment-service.ts`, `src/app/api/webhooks/razorpay/route.ts`, `src/app/api/webhooks/shiprocket/route.ts`)**
   - Authenticated bots could create repeated pending orders holding stock for 30 minutes; webhook endpoints read raw bodies before rate limiting.
9. **INFRA-01 — Scanner/Cache Response Headers & Least-Privilege CI (`next.config.mjs`, `.github/workflows/ci.yml`)**
   - Missing `X-Robots-Tag: noindex, nofollow, noarchive` and strict `Cache-Control: no-store, private` headers on `/admin/*` and sensitive `/api/*` routes; CI workflow omitted explicit `permissions: { contents: read }` and integration-aware `npm run test:all`.

### Verified Functional, Database & Performance Notes
- **Prepaid-only & No Automated Delivery:** Checkout Zod schema and `payment-service.ts` strictly forbid COD (`prepaid-whatsapp` / `razorpay` only). Shiprocket requires explicit manual admin dispatch approval (`dispatchApproved`).
- **Atomic Inventory Reservation:** `reserveStockBatch()` executes atomic conditional `findOneAndUpdate({ stockQuantity: { $gte: qty } }, { $inc: { stockQuantity: -qty } })` inside optional MongoDB transactions (`withOptionalTransaction`), with explicit compensation rollback on standalone deployments.
- **Consent-Gated Analytics:** `CookieConsentManager` only loads Cloudflare Web Analytics after explicit `Accept All` consent (`bb-cookie-consent === 'accepted'`).
- **Remaining Architectural Risk (Documented):** `evaluateCouponForCustomer` + `incrementCouponUsage` updates `usedCount` after order creation/capture rather than locking a per-user redemption document inside the order transaction. Concurrent same-user coupon checkouts could occasionally exceed `perCustomerLimit` under high parallelism unless enforced via a dedicated redemption unique constraint in a future schema iteration.
