# Bloom Blossom — Production Deployment & Operations Checklist (`docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md`)

**Primary Deployment Target:** Vercel (Next.js 16.4.6 App Router) + MongoDB Atlas + Cloudinary + Firebase Phone Auth + Razorpay + Shiprocket.

---

## 1. Environment Variables & Secrets Setup (Vercel Project Settings)

Configure separately per environment (**Production** vs **Preview**). Never share production database or payment keys with Preview deployments, and never commit `.env*` files.

### Required in Production
- **Database:** `MONGODB_URI` (dedicated least-privilege Atlas user scoped to Bloom Blossom database with `readWrite` role only — never Atlas org/project admin; Atlas M10+ replica set recommended for full multi-document transactions).
- **Session & Auth Secrets (Rotate before launch):**
  - `SESSION_SECRET` — **32+ random bytes** (`openssl rand -hex 32`). *(Current dev `.env.local` uses a 23-char value — generate a fresh 32+ byte secret for Vercel Production!)*
  - `CUSTOMER_SESSION_SECRET` — Distinct **32+ random bytes** for `bb_customer` signing.
  - `ADMIN_PASSWORD_HASH` — Generated locally via `node hash-password.js "<StrongUniquePassphrase>"`.
  - `CRON_SECRET` — **32+ random bytes** authenticating `/api/internal/reconcile-payments`.
- **Canonical URL & Proxy Flags:**
  - `NEXT_PUBLIC_APP_URL=https://bloomblossom.vercel.app` (or custom domain)
  - `VERCEL=1` (injected automatically by Vercel)
  - Leave `CLOUDFLARE_PROXY_ENABLED=false`, `TRUST_X_REAL_IP=false`, `TRUST_X_FORWARDED_HOST=false` unless strictly fronted by Cloudflare with Authenticated Origin Pulls.
- **Firebase Auth:** `NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
- **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- **Razorpay:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- **Shiprocket:** `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_PICKUP_PINCODE`, `SHIPROCKET_WEBHOOK_TOKEN`
- **Safe Operational Defaults:**
  - `ALLOW_DEMO_AUTH=false` (hard-blocked outside `NODE_ENV=development`)
  - `ALLOW_WHATSAPP_PREPAID=false` (enforces online prepaid checkout once Razorpay keys are set)
  - `PREPAID_ORDER_EXPIRY_HOURS=24`
  - `CSP_REPORT_ONLY=false` (temporarily set `true` when debugging third-party CSP additions before enforcing)
- **Bot Protection (Recommended):** `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `TURNSTILE_REQUIRED=true` (on `/api/contact` & `/api/newsletter`).

---

## 2. Vercel Deployment & Preview Security

1. Set Node.js version to `24.x` in Vercel Project Settings (`Settings -> General -> Node.js Version`).
2. Enable **Vercel Deployment Protection** (Standard Protection / Vercel Authentication) on Preview deployments so staging URLs cannot be indexed or abused by unauthenticated visitors.
3. Configure scheduled reconciliation every 10–15 minutes targeting `GET` or `POST https://<domain>/api/internal/reconcile-payments` with header `Authorization: Bearer <CRON_SECRET>` (Vercel Cron on Pro or an external authenticated scheduler calling the route).
4. Verify custom domain TLS (`Full / Strict`) and confirm `Strict-Transport-Security`, `Content-Security-Policy`, and `X-Frame-Options` headers on response inspection.

---

## 3. External Service Hardening & Integration Checks

- **MongoDB Atlas:**
  - Restrict Network Access to Vercel outbound infrastructure / VPC peering rather than permanent `0.0.0.0/0` where possible.
  - Enable Continuous Cloud Backups / Daily Snapshots and perform a **staging cluster restore test** quarterly, verifying `indexes.ts` checks pass after restore.
- **Firebase:** Add production domain to `Firebase Console -> Authentication -> Settings -> Authorized Domains`. Verify App Check / phone SMS daily quota alerts.
- **Razorpay:**
  - Configure Webhook URL: `https://<domain>/api/webhooks/razorpay` with events `payment.captured`, `payment.authorized`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`.
  - Verify Razorpay payment capture mode and run a **₹1 live checkout + webhook + admin refund verification**.
- **Shiprocket:** Configure dedicated API user + webhook (`x-api-key` = `SHIPROCKET_WEBHOOK_TOKEN`) to `https://<domain>/api/webhooks/shiprocket`. Verify manual dispatch approval + AWB + tracking webhook.
- **Monitoring & Alerts:**
  - Attach Sentry (or Vercel Log Drains + monitoring webhook) alerting on `5xx` spikes, `[health]` `503` responses, Razorpay signature/amount mismatches, webhook failure status rows, and `auth.login_failed` bursts inside `AdminAuditLog`.
  - Never print secrets, OTPs, tokens, or full PII in logs.

---

## 4. Incident Response, Secret Rotation & Rollback Runbook

### Secret Exposure Procedure
1. **Contain Immediately:** Revoke exposed key in provider console (Razorpay, Shiprocket, Cloudinary, Firebase IAM service account, or Atlas DB password) within 15 minutes.
2. **Rotate Session Secrets:** Replace `SESSION_SECRET`, `CUSTOMER_SESSION_SECRET`, and `CRON_SECRET` in Vercel Production -> triggers immediate invalidation of all existing HMAC cookies and cron tokens.
3. **Audit Logs:** Inspect `AdminAuditLog`, `WebhookEvent`, recent `Order`/`Payment` captures, and Cloudinary upload logs for unauthorized activity during the exposure window.
4. **Clean Git History (if ever committed):** Use `git filter-repo` / BFG if a secret entered commit history and force-rotate all impacted keys regardless.

### Production Rollback Plan
1. In **Vercel -> Deployments**, promote the previous known-good production deployment (`Instant Rollback`) — restores previous app routes/code within seconds.
2. Check schema compatibility: newly added Mongoose fields (`tokenVersion`, `couponReserved`, `reconcileLockAt`, `dispatchInProgress`, `RevokedSubjectModel`) are purely additive/optional, making code rollback backward-compatible with MongoDB documents cleanly.
3. Pause automated `/api/internal/reconcile-payments` scheduler during emergency DB triage, verify DB snapshot integrity, then resume reconciliation.
