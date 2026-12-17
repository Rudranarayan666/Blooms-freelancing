# Bloom Blossom — Production Deployment & Operations Checklist (`docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md`)

**Target:** Cloudflare Pages Free (`out/` static frontend + `/api/*` proxy Function) + Render Starter (backend API) + Cloudflare DNS/CDN/Turnstile + MongoDB Atlas + Cloudinary.
**Domain:** `https://www.bloomblossom.in` (single domain; admin at `/admin`). Vercel and Firebase Phone Auth are not used.

---

## 1. Environment Variables & Secrets

> Private secrets belong **only on Render**. Only `NEXT_PUBLIC_*` and build-time `BACKEND_ORIGIN` / `CATALOG_BUILD_API_URL` belong on **Cloudflare Pages**. Never commit `.env*` files.

### Render Backend (Private)
- **Database:** `MONGODB_URI`
- **Secrets (32+ random bytes each):** `SESSION_SECRET`, `CUSTOMER_SESSION_SECRET`, `PHONE_HMAC_SECRET`, `CRON_SECRET`
- **Admin:** `ADMIN_USERNAME=admin`, `ADMIN_PASSWORD_HASH` (from `node hash-password.js "<password>"`)
- **MSG91:** `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`, `MSG91_SENDER_ID=BLMBLS`, `MSG91_MONTHLY_OTP_CAP=5000`
- **Turnstile:** `TURNSTILE_SECRET_KEY`, `TURNSTILE_REQUIRED=true`, `TURNSTILE_EXPECTED_HOSTNAMES=bloomblossom.in,www.bloomblossom.in`
- **Google OIDC (optional):** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=https://www.bloomblossom.in/api/auth/google/callback`, `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true`
- **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **Razorpay:** live `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Shiprocket:** `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION=Primary`, `SHIPROCKET_PICKUP_PINCODE=400612`, `SHIPROCKET_WEBHOOK_TOKEN`
- **Origin & proxy:** `NEXT_PUBLIC_APP_URL=https://www.bloomblossom.in`, `ALLOWED_ORIGINS=https://www.bloomblossom.in,https://bloomblossom.in`, `CLOUDFLARE_PROXY_ENABLED=true`, `TRUST_X_FORWARDED_HOST=true`, `TRUST_X_REAL_IP=false`
- **Optional:** `CLOUDFLARE_DEPLOY_HOOK_URL`
- **Operational:** `ALLOW_DEMO_AUTH=false`, `ALLOW_WHATSAPP_PREPAID=false`, `PREPAID_ORDER_EXPIRY_HOURS=24`

### Cloudflare Pages (Public)
- `NEXT_PUBLIC_API_BASE_URL=` (empty for single domain)
- `NEXT_PUBLIC_APP_URL=https://www.bloomblossom.in`
- `BACKEND_ORIGIN=https://<render-service>.onrender.com`
- `CATALOG_BUILD_API_URL=https://www.bloomblossom.in`
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY=...`
- `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true` (only if Google login is enabled)

---

## 2. Service Settings

1. **Cloudflare Pages:** Build command `npm run build`; output `out`; Node `24`. Confirm `out/_headers`, `out/_routes.json` and the `/api/*` Function are live.
2. **Render Web Service:** Build `npm ci && npm run backend:build`; start `npm run backend:start`; health check `/ready`.
3. **Startup guard:** Production startup fails if required auth env vars are missing (`MSG91_*`, `PHONE_HMAC_SECRET`, `SESSION_SECRET`/`CUSTOMER_SESSION_SECRET`, `TURNSTILE_SECRET_KEY`, `MONGODB_URI`).
4. **DNS:** `www.bloomblossom.in` → Pages; `bloomblossom.in` → redirect to `www`; Full (strict) TLS.

---

## 3. External Service Checks

- **MongoDB Atlas:** Enable backups; confirm connection and indexes (`npm run seed` if new DB).
- **MSG91:** Confirm DLT template with `##OTP##` variable and sender `BLMBLS`.
- **Turnstile:** Add `bloomblossom.in` and `www.bloomblossom.in`; set both keys.
- **Razorpay:** Register `https://www.bloomblossom.in/api/webhooks/razorpay`; run a ₹1 live checkout + webhook + admin refund test.
- **Shiprocket:** Register `https://www.bloomblossom.in/api/webhooks/shiprocket`; test manual dispatch + tracking sync.
- **Cron:** Schedule `POST https://www.bloomblossom.in/api/internal/reconcile-payments` with `Authorization: Bearer <CRON_SECRET>` every 10–15 min.
- **Google:** Add redirect URI `https://www.bloomblossom.in/api/auth/google/callback`.

---

## 4. Post-Deploy Smoke Test

1. `GET https://www.bloomblossom.in/` and `/shop`, `/product/<slug>` load.
2. `GET https://www.bloomblossom.in/ready` returns 200.
3. `/admin` login works; settings, products, orders pages load.
4. Customer OTP login, cart, checkout (full + partial if enabled), and order view work.
5. Contact and newsletter forms submit (Turnstile active).
6. Razorpay webhook and cron reach the API.

---

## 5. Rollback & Incident Response

- **Frontend:** Cloudflare Pages → Deployments → Rollback.
- **Backend:** Render → Manual Deploy → Rollback.
- **Secret exposure:** revoke keys at the provider, rotate session secrets on Render (invalidates cookies), review `AdminAuditLog` and `WebhookEvent`.
