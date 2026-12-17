# Bloom Blossom — Production Deployment & Operations Guide (`docs/DEPLOYMENT.md`)

> **Hosting Policy:** Production hosting uses **Cloudflare Pages Free** (`out/` static storefront + admin UI) + **Render Starter** (standalone Node.js backend API) + **Cloudflare DNS/Security/Turnstile** + **MongoDB Atlas Flex** + **Cloudinary**. Vercel is intentionally **not** used.

---

## 1. Split Deployment Architecture

1. **Cloudflare Pages (`out/` Static Export):**
   - **Build command:** `npm run build` (runs `node scripts/sync-cloudflare-headers.mjs && next build` with `output: 'export'`).
   - **Build output directory:** `out`
   - **Node version:** `24`
   - **Public build env vars (safe for client bundle only):**
     - `NEXT_PUBLIC_API_BASE_URL=https://api.bloomblossom.in`
     - `NEXT_PUBLIC_APP_URL=https://www.bloomblossom.in`
     - `NEXT_PUBLIC_SITE_URL=https://www.bloomblossom.in`
     - `NEXT_PUBLIC_TURNSTILE_SITE_KEY=...`
     - `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=...` (if used client-side)
     - `NEXT_PUBLIC_CLOUDFLARE_BEACON_TOKEN=...` (optional consent-gated Web Analytics)
     - `CATALOG_BUILD_API_URL=https://api.bloomblossom.in` (build-time only, fetches public products/categories for SSG `generateStaticParams` & `sitemap.xml`; never bundled into JS)
2. **Render Web Service (`dist-backend/server/index.js`):**
   - **Build command:** `npm ci && npm run backend:build`
   - **Start command:** `npm run backend:start` (runs `node dist-backend/server/index.js`, binds `0.0.0.0:$PORT`)
   - **Health Check Path:** `/ready` (or `/health` / `/api/health`)
   - Executes all REST routes (`src/server/router.ts`), MongoDB Atlas access, MSG91 OTP, Google OIDC PKCE, RBAC Admin REST API (`/api/admin/*`), Cloudinary uploads, Razorpay verification, Shiprocket APIs, rate limiting, and cron/webhook endpoints.
3. **DNS Layout (Cloudflare):**
   - Root `bloomblossom.in` -> 301 redirect rule to `https://www.bloomblossom.in` (or apex alias to Cloudflare Pages)
   - `www.bloomblossom.in` (Proxied) -> Cloudflare Pages custom domain
   - `api.bloomblossom.in` (Proxied) -> Render custom domain `CNAME` (`SameSite` cookie sibling!)
   - Ensure `CLOUDFLARE_PROXY_ENABLED=true` on Render so `getClientIp` trusts `cf-connecting-ip`.
4. **Catalog Change Rebuild Automation:**
   - Generate a **Cloudflare Pages Deploy Hook** URL and store it **exclusively on Render** as `CLOUDFLARE_DEPLOY_HOOK_URL`.
   - Admin catalog/content/settings mutations automatically invalidate backend TTL cache and schedule a 20-second debounced rebuild POST to that hook (`POST /api/admin/catalog/rebuild` can also trigger it manually).

---

## 2. Required Environment Variables (Render Dashboard — Private)

Copy `.env.example` keys into Render Environment Settings (never set private secrets on Cloudflare Pages):

1. **Database:** `MONGODB_URI`
2. **Customer OTP (MSG91) & Google OIDC:** `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`, `MSG91_SENDER_ID`, `MSG91_MAX_MONTHLY_SMS`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=https://api.bloomblossom.in/api/auth/google/callback`
3. **Bot Protection (Cloudflare Turnstile):** `TURNSTILE_SECRET_KEY`, `TURNSTILE_REQUIRED=true`
4. **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
5. **Razorpay:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
6. **Shiprocket:** `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_PICKUP_PINCODE`, `SHIPROCKET_WEBHOOK_TOKEN`
7. **Security, Sessions & Origin:**
   - `SESSION_SECRET` (32+ random bytes)
   - `CUSTOMER_SESSION_SECRET` (separate 32+ random bytes)
   - `PHONE_HASH_SECRET` (separate 32+ random bytes)
   - `ADMIN_PASSWORD_HASH` (generated via `node hash-password.js "<StrongPassword>"`)
   - `CRON_SECRET` (32+ random bytes)
   - `NEXT_PUBLIC_APP_URL=https://www.bloomblossom.in`
   - `ALLOWED_ORIGINS=https://www.bloomblossom.in,https://bloomblossom.in`
   - `CLOUDFLARE_PROXY_ENABLED=true`
   - `CLOUDFLARE_DEPLOY_HOOK_URL=https://api.cloudflare.com/client/v4/pages/webhooks/deploy_hooks/...`
   - `ALLOW_DEMO_AUTH=false`

---

## 3. Webhook Endpoints to Register

- **Razorpay Dashboard -> Webhooks:**
  - URL: `https://api.bloomblossom.in/api/webhooks/razorpay`
  - Secret: matches `RAZORPAY_WEBHOOK_SECRET`
  - Events: `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`
- **Shiprocket Dashboard -> Settings -> API / Webhooks:**
  - URL: `https://api.bloomblossom.in/api/webhooks/shiprocket`
  - Header `x-api-key`: matches `SHIPROCKET_WEBHOOK_TOKEN`
- **Google Cloud Console -> OAuth 2.0 Client:**
  - Authorized redirect URI: `https://api.bloomblossom.in/api/auth/google/callback`
  - Authorized JavaScript origin (not used for PKCE backend flow, keep backend-only): `https://www.bloomblossom.in`
- **Scheduled Payment Reconciliation:**
  - External cron (every 10–15 min): `POST https://api.bloomblossom.in/api/internal/reconcile-payments` with `Authorization: Bearer <CRON_SECRET>`

---

## 4. Database Initialization

Run once after provisioning MongoDB Atlas (or trigger via `/admin/dashboard` -> Seed button):
```bash
npm run seed
```
