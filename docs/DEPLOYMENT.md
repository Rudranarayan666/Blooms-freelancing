# Bloom Blossom — Production Deployment & Operations Guide (`docs/DEPLOYMENT.md`)

> **Hosting Policy:** Production uses **Cloudflare Pages Free** (`out/` static storefront + admin UI + `/api/*` proxy Function) + **Render Starter** (standalone Node.js backend API) + **Cloudflare DNS/Security/Turnstile** + **MongoDB Atlas** + **Cloudinary**. Vercel is not used.

---

## 1. Deployment Architecture (Single Domain — Recommended)

The whole app uses one domain: **`https://www.bloomblossom.in`**.

- **Cloudflare Pages** serves the static site and hosts `functions/api/[[path]].ts`, which forwards every `/api/*` request to the Render backend (`BACKEND_ORIGIN`).
- **Render** runs the API server (`dist-backend/server/index.js`).
- Browser requests are same-origin (`/api/*`), so cookies are first-party and no CORS is needed.
- Admin is at `https://www.bloomblossom.in/admin` (not a separate subdomain).

### Cloudflare Pages Settings

- **Build command:** `npm run build` (runs `node scripts/sync-cloudflare-headers.mjs && next build` → `out/`)
- **Output directory:** `out`
- **Node version:** `24`
- **Environment variables (public only):**
  - `NEXT_PUBLIC_API_BASE_URL=` (leave **empty** for single domain)
  - `NEXT_PUBLIC_APP_URL=https://www.bloomblossom.in`
  - `BACKEND_ORIGIN=https://<your-render-service>.onrender.com`
  - `CATALOG_BUILD_API_URL=https://www.bloomblossom.in` (build-time fetch of public catalog for SSG; proxies to Render)
  - `NEXT_PUBLIC_TURNSTILE_SITE_KEY=...`
  - `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true` (only after Google keys are set)
  - `NEXT_PUBLIC_CLOUDFLARE_BEACON_TOKEN=...` (optional)
  - Do **not** put private secrets on Cloudflare Pages.

### Render Web Service Settings

- **Build command:** `npm ci --include=dev && npm run backend:build`
- **Start command:** `npm run backend:start`
- **Health check path:** `/ready`
- Copy the private values from `.env` into Render Environment Settings.

### Optional Split-Domain Mode

If you prefer `https://api.bloomblossom.in` on Render instead of the proxy:
- Set `NEXT_PUBLIC_API_BASE_URL=https://api.bloomblossom.in` and leave `BACKEND_ORIGIN` empty on Cloudflare Pages.
- Set `ALLOWED_ORIGINS=https://www.bloomblossom.in,https://bloomblossom.in` on Render.
- Register webhooks/redirect URIs with `https://api.bloomblossom.in/...`.
- Point DNS `api.bloomblossom.in` to Render (proxied through Cloudflare).

---

## 2. Render Environment Variables (Private)

1. **Database:** `MONGODB_URI`
2. **MSG91 OTP:** `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`, `MSG91_SENDER_ID=BLMBLS`, `MSG91_MONTHLY_OTP_CAP=5000`
3. **Google OIDC (optional):** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=https://www.bloomblossom.in/api/auth/google/callback`, `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true`
4. **Turnstile:** `TURNSTILE_SECRET_KEY`, `TURNSTILE_REQUIRED=true`, `TURNSTILE_EXPECTED_HOSTNAMES=bloomblossom.in,www.bloomblossom.in`
5. **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
6. **Razorpay:** `RAZORPAY_KEY_ID` (live), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
7. **Shiprocket:** `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION=Primary`, `SHIPROCKET_PICKUP_PINCODE=400612`, `SHIPROCKET_WEBHOOK_TOKEN`
8. **Security & session:** `SESSION_SECRET`, `CUSTOMER_SESSION_SECRET`, `PHONE_HMAC_SECRET`, `PHONE_HMAC_KEY_VERSION=1`, `ADMIN_USERNAME=admin`, `ADMIN_PASSWORD_HASH`, `CRON_SECRET`
9. **Origin & proxy:** `NEXT_PUBLIC_APP_URL=https://www.bloomblossom.in`, `ALLOWED_ORIGINS=https://www.bloomblossom.in,https://bloomblossom.in`, `CLOUDFLARE_PROXY_ENABLED=true`, `TRUST_X_FORWARDED_HOST=true`, `TRUST_X_REAL_IP=false`
10. **Operational:** `ALLOW_DEMO_AUTH=false`, `ALLOW_WHATSAPP_PREPAID=false`, `PREPAID_ORDER_EXPIRY_HOURS=24`, `CLOUDFLARE_DEPLOY_HOOK_URL=...` (optional; triggers static rebuild after admin changes)

All secrets must be 32+ random bytes (`openssl rand -hex 32`). `ADMIN_PASSWORD_HASH` must be a valid bcrypt hash from `node hash-password.js "<password>"`.

---

## 3. Webhooks, OAuth & Cron Endpoints

- **Razorpay:** `https://www.bloomblossom.in/api/webhooks/razorpay` — events `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`
- **Shiprocket:** `https://www.bloomblossom.in/api/webhooks/shiprocket` — header `x-api-key: <SHIPROCKET_WEBHOOK_TOKEN>`
- **Google OAuth redirect URI:** `https://www.bloomblossom.in/api/auth/google/callback`
- **Payment reconciliation cron (every 10–15 min):** `POST https://www.bloomblossom.in/api/internal/reconcile-payments` with `Authorization: Bearer <CRON_SECRET>`

---

## 4. DNS & TLS

- `www.bloomblossom.in` → Cloudflare Pages custom domain (proxied).
- `bloomblossom.in` → redirect rule to `https://www.bloomblossom.in` (or alias to Pages).
- SSL/TLS mode: Full (strict).

---

## 5. Database Initialization

Run once after provisioning MongoDB Atlas (or use the Seed button in Admin):
```bash
npm run seed
```
