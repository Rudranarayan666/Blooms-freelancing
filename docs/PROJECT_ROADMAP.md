# Bloom Blossom — Project Roadmap

**Development Team:** TECHRICIATE (Two-Developer Project)  
**Agreed Value:** ₹43,000 (`₹17,000` advance received, `₹26,000` remaining)  
**Timeline:** 5–7 Weeks (including 1-week buffer)  
**Branch Strategy:**
- `main` — stable release branch
- `integration/bloom-blossom` — joint staging verification branch
- `feature/storefront-ux` — Developer A (Storefront, Frontend, Discovery & UX)
- `feature/commerce-backend` — Developer B (Backend, Database, Razorpay, Shiprocket, Admin & Infra)

---

## Phase 1 — Codebase Audit, Architecture & Security Hardening (Week 1)
- [x] Inspect `src/` modular monolith architecture (`app/`, `features/`, `server/`, `config/`).
- [x] Document Cloudflare + Render + MongoDB Atlas + Cloudinary + Razorpay + Shiprocket boundaries.
- [x] Lock CSRF same-origin validation (`isAllowedOrigin`), rate limiting (`cf-connecting-ip`), HMAC signed cookies (`bb_customer`, `bb_admin`), and atomic stock reservation.
- [x] Remove non-approved Vercel runtime/analytics coupling and add `/api/health`.

## Phase 2 — Core Commerce, Custom Hampers & Prepaid Checkout (Weeks 2–3)
- [x] Server-authoritative cart pricing (`verifyAndPriceCartItems`) and stock validation.
- [x] Razorpay Prepaid Order API (`/api/payments/razorpay/order`), Payment Verification (`/api/payments/razorpay/verify`), and Idempotent Webhooks (`/api/webhooks/razorpay`).
- [x] Guided Gift Finder (`/gift-finder`) and Interactive Custom Hamper Builder (`/build-hamper`) with gift note + substitution preference.
- [x] Customer Account (`/account`) with Firebase OTP login, saved addresses, order history, one-click reorder, and self-service data deletion (`/api/account/delete`).

## Phase 3 — Agreed Shiprocket Integration, Customer Reviews & Admin Operations (Weeks 3–4)
- [x] Agreed Shiprocket integration (`src/server/integrations/shiprocket.ts`) — manual admin shipment push (`createShiprocketOrder`) and tracking sync (`trackShiprocketShipment`), with zero automated driver dispatch or fleet routing.
- [x] Customer tracking lookup API (`/api/orders/[orderNumber]/track`) with ownership verification and interactive timeline in `/account`.
- [x] Customer product reviews API (`/api/reviews`), product page review submission UI (`ProductReviews`), and Admin moderation panel (`/admin/dashboard/reviews`).
- [x] Full Admin Dashboard (`/admin/dashboard`) covering Products, Categories, Orders, Reviews, Site Content, Settings, and business summary metrics.

## Phase 4 — Accessibility, Legal Compliance & Responsive QA (Weeks 4–5)
- [x] Privacy Policy, Terms & Conditions, Cookie Policy, Refund, Shipping, and Substitution pages (`/policies/[slug]`).
- [x] Consent-gated analytics banner (`CookieConsentManager`) + Footer `Cookie Preferences` trigger.
- [x] Consistent accessible `Checkbox` UI primitive across forms, WCAG contrast tokens, skip link, keyboard `Escape` handlers, and admin image `alt` text.
- [ ] Live responsive QA across `320px`, `360px`, `390px`, `430px`, and `1440px` on deployed staging URL.

## Phase 5 — Client Asset Population & Production Release (Weeks 5–7 incl. 1-week buffer)
- [ ] Client provides final high-resolution photography, catalog copy, Razorpay KYC Live Keys, Shiprocket API credentials, and Cloudflare DNS delegation.
- [ ] Deploy production Node web service to Render (`/api/health`) fronted by Cloudflare DNS/Proxy/HTTPS.
- [ ] Run end-to-end Razorpay live-mode verification (`₹1` smoke test + refund) and Shiprocket dispatch verification.
- [ ] Final 14-day post-delivery visual tweak window & 30-day reproducible bug-fix warranty window.
