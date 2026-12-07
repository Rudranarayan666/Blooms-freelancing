# Bloom Blossom — Implementation Status & Deployment Architecture

**Team:** TECHRICIATE (`feature/storefront-ux` + `feature/commerce-backend` -> `integration/bloom-blossom` -> `main`)  
**Current Branch:** `integration/bloom-blossom` -> `main` (Unified Release)

---

## 1. Confirmed Deployment Split: Cloudflare + Render Architecture

Because this codebase uses **Next.js 16 SSR (`force-dynamic` pages), Next.js Server Actions (`src/app/admin/dashboard/actions.ts`), Mongoose (`MongoDB Atlas`), Cloudinary Node SDK, Shiprocket REST APIs, and `firebase-admin`**, a static-only Cloudflare Pages export (`output: 'export'`) **cannot** execute the server routes or Server Actions directly.

### Exact Responsibility Split (Zero-Rewrite Production Setup)
1. **Render (Application & Backend Host):**
   - Hosts the unified Next.js 16 Node Web Service (`npm ci && npm run build`, start `npm start`).
   - Serves SSR Storefront pages, Admin Dashboard (`/admin/dashboard/*`), Server Actions, API routes (`/api/checkout`, `/api/payments/razorpay/*`, `/api/webhooks/razorpay`, `/api/reviews`, `/api/account/*`, `/api/orders/[orderNumber]/track`), and `/api/health`.
2. **Cloudflare (DNS, CDN, HTTPS, Security & Optional Edge Analytics):**
   - Manages DNS and **Proxied (orange-cloud)** HTTPS termination in front of the Render service.
   - Provides edge DDoS protection, WAF/Bot mitigation, static asset edge caching (`_next/static/*`, images), and forwards true visitor IP via `cf-connecting-ip` (handled in `src/backend/security/rate-limit.ts`).
   - Optionally runs consent-gated **Cloudflare Web Analytics** (`NEXT_PUBLIC_CLOUDFLARE_BEACON_TOKEN`) only after cookie banner acceptance.
3. **MongoDB Atlas:** Primary persistence for Products, Categories, Orders, Customer Profiles/Addresses, Reviews, and Site Content.
4. **Cloudinary:** Authoritative media storage for uploaded product, category, banner, and review images.
5. **Razorpay & Shiprocket:** Prepaid checkout processing + manual admin-initiated Shiprocket order sync and tracking updates.

*(Architectural Note: Running a standalone Cloudflare Pages static frontend with a separate API backend would require rewriting all SSR Server Components and `/admin/dashboard/actions.ts` into client-fetched REST endpoints. Keeping Next.js unified on Render behind Cloudflare Proxy satisfies the Render + Cloudflare stack with zero unnecessary architectural rewrite.)*

---

## 2. Current Phase Completion Summary

### Completed
- Storefront discovery pages (`/`, `/shop`, `/shop/[category]`, `/product/[slug]`, `/gift-finder`, `/build-hamper`, `/about`, `/contact`, `/policies/[slug]`).
- Prepaid Cart, Checkout (`/checkout`), Razorpay order creation, HMAC verification, webhook idempotency, and atomic stock reservation/restoration.
- Customer Account (`/account`) with Mobile OTP auth, saved addresses, reorder flow, self-service data deletion (`/api/account/delete`), and interactive Order Tracking Timeline (`/api/orders/[orderNumber]/track`).
- Product Reviews system: verified-purchase detection (`src/backend/customers/engagement-service.ts`), moderation queue (`pending` / `approved` / `rejected`), `/api/reviews`, storefront `ProductReviews` component, and Admin Reviews Moderation (`/admin/dashboard/reviews`).
- Agreed Shiprocket integration (`src/backend/shipping/shiprocket.ts` & `src/backend/shipping/shipment-service.ts`): manual admin dispatch approval, **"Push to Shiprocket"**, and **"Sync Tracking"** actions, plus webhooks (`/api/webhooks/shiprocket`), explicitly excluding automated delivery-person dispatch/routing.
- Expanded 16-model MongoDB backend (`src/backend/*`): Coupons, Hampers engine, Inventory reservations/logs, Payments & Refunds, Customers, Audit Logs, and Admin Operations panels (`/admin/dashboard/{coupons,customers,hampers,inventory,payments,shipments,reviews}`).
- Accessibility & legal polish: consistent `Checkbox` primitive, WCAG AA colors, Skip link, keyboard `Escape` handlers, alt text, Cookie Policy, and consent-gated analytics.

### Blocked / Pending Third-Party Credentials & Client Inputs
- Production environment variables (`MONGODB_URI`, `CLOUDINARY_*`, `FIREBASE_*`, `RAZORPAY_*`, `SHIPROCKET_*`, `NEXT_PUBLIC_APP_URL`, `SESSION_SECRET`, `ADMIN_PASSWORD_HASH`) in Render.
- Live Shiprocket AWB / tracking E2E test once client provides Shiprocket API user credentials.
- Live Razorpay capture/refund smoke test once client provides KYC-verified live keys.
- Responsive visual QA sweep (`320px`, `360px`, `390px`, `430px`, `1440px`) against deployed staging Render URL behind Cloudflare HTTPS.
