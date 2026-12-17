# Bloom Blossom — Production Deployment & Operations Checklist (`docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md`)

**Approved Production Deployment Target:**
- **Cloudflare Pages Free (`out/` Static Frontend)** + **Render Starter (`dist-backend/server/index.js` Backend API)** + **Cloudflare DNS/CDN/Turnstile Free** + **MongoDB Atlas Flex** + **Cloudinary**.
- *(Vercel and legacy Firebase Phone Auth are not used in production.)*

**Planned Infrastructure Budget Target ($20–$25/mo):**
- Cloudflare Pages Free (`$0`) + Cloudflare Turnstile Free (`$0`) + Render Starter (`~$7/mo`) + MongoDB Atlas Flex (target within `$20–$25/mo` cap) + Cloudinary Free Tier (monitor monthly credits/transformations) + MSG91 prepaid OTP SMS balance.

---

## 1. Environment Variables & Secrets Separation

> Private secrets belong **exclusively on Render**. Only `NEXT_PUBLIC_*` and build-time `CATALOG_BUILD_API_URL` belong on **Cloudflare Pages**. Never commit `.env*` files.

### Render Backend (Private Environment Variables)
- **Database:** `MONGODB_URI` (dedicated least-privilege Atlas `readWrite` user scoped to Bloom Blossom database).
- **Session, Auth & Webhook Secrets:**
  - `SESSION_SECRET` — **32+ random bytes** (`openssl rand -hex 32`)
  - `CUSTOMER_SESSION_SECRET` — Distinct **32+ random bytes**
  - `PHONE_HASH_SECRET` — Distinct **32+ random bytes**
  - `ADMIN_PASSWORD_HASH` — Generated via `node hash-password.js "<StrongUniquePassphrase>"`
  - `CRON_SECRET` — **32+ random bytes** authenticating `/api/internal/reconcile-payments`
- **Origin & Proxy Trust:**
  - `NEXT_PUBLIC_APP_URL=https://www.bloomblossom.in`
  - `ALLOWED_ORIGINS=https://www.bloomblossom.in,https://bloomblossom.in`
  - `CLOUDFLARE_PROXY_ENABLED=true`
  - `TRUST_X_REAL_IP=false`, `TRUST_X_FORWARDED_HOST=false`
  - `CLOUDFLARE_DEPLOY_HOOK_URL` — Cloudflare Pages Deploy Hook URL for 20s-debounced catalog rebuilds
- **MSG91 OTP + Google OIDC PKCE + Turnstile:**
  - `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`, `MSG91_SENDER_ID`, `MSG91_MAX_MONTHLY_SMS`
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI=https://api.bloomblossom.in/api/auth/google/callback`
  - `TURNSTILE_SECRET_KEY`, `TURNSTILE_REQUIRED=true`
- **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **Razorpay:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Shiprocket:** `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_PICKUP_PINCODE`, `SHIPROCKET_WEBHOOK_TOKEN`
- **Operational Defaults:** `ALLOW_DEMO_AUTH=false`, `ALLOW_WHATSAPP_PREPAID=false`, `PREPAID_ORDER_EXPIRY_HOURS=24`

### Cloudflare Pages (Public Frontend Environment Variables)
- `NEXT_PUBLIC_API_BASE_URL=https://api.bloomblossom.in`
- `NEXT_PUBLIC_APP_URL=https://www.bloomblossom.in`
- `NEXT_PUBLIC_SITE_URL=https://www.bloomblossom.in`
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY=...`
- `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=...`
- `CATALOG_BUILD_API_URL=https://api.bloomblossom.in`

---

## 2. Cloudflare Pages & Render Service Verification

1. **Cloudflare Pages:**
   - Build command: `npm run build` (`scripts/sync-cloudflare-headers.mjs` + `next build` -> `out/`)
   - Output directory: `out`, Node.js `24`.
   - Confirm `public/_headers` is emitted inside `out/_headers` with strict CSP (`connect-src` pointing to `https://api.bloomblossom.in`) and `X-Robots-Tag: noindex, nofollow, noarchive` + `Cache-Control: no-store` on `/admin*`, `/account*`, `/checkout*`.
2. **Render Web Service:**
   - Build command: `npm ci && npm run backend:build`
   - Start command: `npm run backend:start`
   - Health check path: `/ready` (expects HTTP `200`).
3. **DNS & Same-Site Cookies:**
   - Bind `www.bloomblossom.in` to Cloudflare Pages and `api.bloomblossom.in` to Render (`Full (strict)` TLS).
   - Verify browser login on `/account` and `/admin` preserves `bb_customer` (`SameSite=Lax`) and `bb_admin` (`SameSite=Strict`) across reloads.

---

## 3. External Service Hardening & Integration Checks

- **MongoDB Atlas:** Enable Continuous Cloud Backups / Daily Snapshots and perform a quarterly restore check.
- **MSG91 & Turnstile:** Verify live DLT template delivery, 60s resend cooldown, and monthly SMS hard cap before launch.
- **Razorpay:** Register `https://api.bloomblossom.in/api/webhooks/razorpay` (`payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`), set scheduled cron every 10–15 min to `POST https://api.bloomblossom.in/api/internal/reconcile-payments` (`Authorization: Bearer <CRON_SECRET>`), and execute a **Rs 1 live checkout + webhook + admin refund verification**.
- **Shiprocket:** Register `https://api.bloomblossom.in/api/webhooks/shiprocket` (`x-api-key: <SHIPROCKET_WEBHOOK_TOKEN>`) and verify manual dispatch + tracking webhook.
- **Monitoring & Alerts:** Alert on `5xx` spikes, `/ready` `503` responses, Razorpay signature/amount mismatches, webhook failure rows, and `auth.login_failed` bursts inside `AdminAuditLog`.

---

## 4. Incident Response, Secret Rotation & Rollback Runbook

### Secret Exposure Procedure
1. **Contain Immediately:** Revoke compromised credentials in Razorpay, Shiprocket, Cloudinary, MSG91, Google OAuth, or MongoDB Atlas within 15 minutes.
2. **Rotate Session Secrets:** Replace `SESSION_SECRET`, `CUSTOMER_SESSION_SECRET`, `PHONE_HASH_SECRET`, and `CRON_SECRET` on Render -> immediately invalidates existing cookies and cron tokens.
3. **Audit Logs:** Inspect `AdminAuditLog`, `WebhookEvent`, recent `Order`/`Payment` records, and Cloudinary upload logs.
4. **Clean Git History (if committed):** Rewrite affected commits (`git filter-repo` / BFG) and rotate all impacted keys.

### Production Rollback Plan
1. **Frontend (Cloudflare Pages):** Re-promote the previous known-good deployment in **Cloudflare Pages -> Deployments -> Rollback**.
2. **Backend (Render):** Trigger **Manual Deploy -> Rollback to previous commit/deploy** on Render Web Service.
3. Pause `/api/internal/reconcile-payments` cron during emergency DB triage, verify snapshot integrity, then resume.
