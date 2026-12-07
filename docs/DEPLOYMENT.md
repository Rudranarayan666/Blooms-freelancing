# Bloom Blossom — Production Deployment & Operations Guide (`docs/DEPLOYMENT.md`)

> **Hosting Policy:** Production hosting uses **Render** (Next.js application/backend) + **Cloudflare** (DNS, Proxy/CDN, HTTPS, Security, optional consent-gated Web Analytics) + **MongoDB Atlas** + **Cloudinary**. Vercel is intentionally **not** used.

## Architecture Split (Cloudflare + Render)

1. **Render (Application & Backend Runtime):**
   - Runs the unified Next.js 16 Node Web Service (`npm ci && npm run build`, start `npm start`, Health Check Path `/api/health`).
   - Executes SSR storefront routes (`src/app/(storefront)/*`), Admin Dashboard (`src/app/admin/dashboard/*`), Server Actions (`src/app/admin/dashboard/actions.ts`), Mongoose/MongoDB Atlas queries, Cloudinary uploads, Razorpay verification, and Shiprocket REST calls.
   - *(Note: Standard static Cloudflare Pages `output: 'export'` cannot execute Next.js Server Actions or Node `mongoose`/`firebase-admin` routes without rewriting them behind separate REST APIs.)*
2. **Cloudflare (DNS, Proxy, CDN, Security & Optional Analytics):**
   - Terminates HTTPS and provides CDN edge caching, WAF/DDoS protection, and `cf-connecting-ip` forwarding (read by `src/backend/security/rate-limit.ts`).
   - Consent-gated **Cloudflare Web Analytics** (`NEXT_PUBLIC_CLOUDFLARE_BEACON_TOKEN`) activates only after explicit Cookie Banner acceptance.
3. **MongoDB Atlas:** Replica set storing 16 collections (Products, Categories, Coupons, HamperConfigs, Reviews, Users, Carts, Wishlists, Orders, Payments, Shipments, WebhookEvents, SiteContent, SiteSettings, AdminAuditLogs, RateLimits).
4. **Cloudinary:** Authoritative media storage (`bloom-blossom/products`, `categories`, `banners`, `reviews`).
5. **Razorpay & Shiprocket:** Prepaid checkout + Webhook reconciliation (`NO COD`), plus manual admin-approved Shiprocket dispatch & tracking (`NO automated driver dispatch`).

## Required Environment Variables (Render Dashboard)

Copy `.env.example` keys into Render Environment Variables (never commit secrets):

1. **Database:** `MONGODB_URI`
2. **Firebase Client & Admin:** `NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
3. **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
4. **Razorpay:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
5. **Shiprocket:** `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_PICKUP_PINCODE`, `SHIPROCKET_WEBHOOK_TOKEN`
6. **Analytics (Optional Consent-Gated):** `NEXT_PUBLIC_CLOUDFLARE_BEACON_TOKEN`
7. **Security & Origin:**
   - `SESSION_SECRET` (32+ random bytes)
   - `CUSTOMER_SESSION_SECRET` (separate 32+ random bytes)
   - `ADMIN_PASSWORD_HASH` (generated via `node hash-password.js <StrongPassword>`)
   - `NEXT_PUBLIC_APP_URL=https://bloomblossom.in` (replace with client production domain)
   - `ALLOW_DEMO_AUTH=false`

## Webhook Endpoints to Register

- **Razorpay Dashboard → Webhooks:**
  - URL: `https://<your-domain>/api/webhooks/razorpay`
  - Secret: matches `RAZORPAY_WEBHOOK_SECRET`
  - Events: `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`
- **Shiprocket Dashboard → Settings → API / Webhooks:**
  - URL: `https://<your-domain>/api/webhooks/shiprocket`
  - Header `x-api-key`: matches `SHIPROCKET_WEBHOOK_TOKEN`

## Database Initialization

Run once after provisioning MongoDB Atlas (or trigger via `/admin/dashboard` → Seed button):
```bash
npm run seed
```
