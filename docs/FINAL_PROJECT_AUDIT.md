# Bloom Blossom — Final Project Audit (17 December 2026)

**Scope:** Full project review after Stage 1 security hardening, Stage 2A split architecture, Stages 3–10 features, and the admin/partial-payment changes.
**Method:** Code inspection, configuration review (without printing secrets), route/RBAC review, dependency audit, and local checks.

---

## 1. Completed and Verified

- **Architecture split:** Static Next.js export (`out/`) + standalone backend (`dist-backend/`) + Cloudflare Pages `/api/*` proxy Function for single domain `www.bloomblossom.in`.
- **Security hardening (Stages 1–2A):** Allowlisted CORS, strict origin guard, distributed rate limits, admin RBAC (`owner`/`admin`/`staff`), token revocation, fail-closed production auth, Razorpay signature verification, webhook deduplication, atomic stock/coupon handling, Cloudinary upload validation, security headers and CSP.
- **Features (Stages 3–10):** MSG91 OTP + Google OIDC PKCE, customer account/addresses/personalisation, cart/wishlist/quote, coupons, partial-payment change request with ledger and admin balance collection, store modes (NORMAL / PAUSE / MAINTENANCE), Shiprocket dispatch/tracking, reviews, newsletter/contact, gift finder, hamper builder.
- **Admin controls:** Settings form (delivery fees, thresholds, partial-payment fee, payments, features, contact, availability), content form (social/map links), product `costPrice`/partial eligibility, admin guide and grouped sidebar. Primary login (`admin` / `ADMIN_USERNAME` / `owner`) has owner access.
- **Config:** `.env` has valid bcrypt admin hash, 32+ byte session/HMAC/cron secrets, Mongo/Cloudinary configured, test-mode Razorpay keys. `.env.development` exists for local dev.
- **Checks (after this audit's fixes):** `npx tsc --noEmit`, `npm run backend:typecheck`, `npm run lint`, `npm test` (82/82), `npm run build` all passed (exit 0). `npm audit --omit=dev`: 0 vulnerabilities.

---

## 2. Issues Found in This Audit and Fixed Now

1. **Contact and newsletter forms did not send Turnstile tokens.** With `TURNSTILE_REQUIRED=true` their submissions would fail with `BOT_VERIFICATION_REQUIRED`. Fixed in `contact-form.tsx` and `newsletter-subscribe.tsx` (widget, token, submit gating, reset after request).
2. **Local development origin guard failure.** Next dev runs on `localhost:3000` and the API on `localhost:4000`; the origin guard rejected localhost origins because `ALLOWED_ORIGINS` contains only the production domain. Fixed in `src/backend/security/request-guards.ts` to allow localhost↔localhost in non-production only (mirrors CORS logic).
3. **Stale documentation.** README, `docs/DEPLOYMENT.md` and `docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md` described the old split-domain (`api.bloomblossom.in`), old env key `MSG91_MAX_MONTHLY_SMS`, Vercel and Firebase auth. Updated to the current single-domain setup and correct env names. Old audit docs now have historical banners, and `docs/TEST_REPORT.md` has current results. Added this report.
4. **Legacy cleanup.** Removed 9 unused `FIREBASE_*` keys from `.env`.
5. **Stronger production startup check.** Production startup now also fails fast when `ADMIN_PASSWORD_HASH` (valid bcrypt format), `CRON_SECRET` (16+ chars), or any Razorpay key (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) is missing. It logs a warning when a test-mode Razorpay key is used in production.

---

## 3. Still Pending (User Action Required)

### Required credentials missing from `.env`
- `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID` (sender `BLMBLS`, template variable `##OTP##`)
- `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`
- Live `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (current keys are TEST mode), `RAZORPAY_WEBHOOK_SECRET`
- `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_WEBHOOK_TOKEN` (confirm pickup location `Primary`, pincode `400612`)
- Optional Google login: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, then `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true`

### Hosting values (not in local `.env`)
- Render: copy private values from `.env`, add `CLOUDFLARE_DEPLOY_HOOK_URL` (optional).
- Cloudflare Pages: `BACKEND_ORIGIN` (Render URL), `CATALOG_BUILD_API_URL=https://www.bloomblossom.in`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED` (if used), leave `NEXT_PUBLIC_API_BASE_URL` empty.

### After keys are added
- Register webhooks, OAuth redirect URI and cron on `https://www.bloomblossom.in/...`.
- Run a live test: OTP login, ₹1 Razorpay payment + webhook, refund, Shiprocket dispatch, contact/newsletter form.
- Enable "partial advance payments" and per-product eligibility in Admin if wanted.
- Commit the uncommitted files before deploy (`functions/`, `public/_routes.json` are untracked; many modified files are unstaged).

---

## 4. Overlooked / Minor Items

- Render backend URL is publicly reachable; rate limits trust `cf-connecting-ip`/`x-forwarded-for`. The proxy overwrites `x-forwarded-for` with the real client IP, but direct requests to Render can spoof it. Restrict Render access or use a shared header check if abuse appears.
- Admin role `admin` can change all operations/settings, but managing admin-user logins stays owner-only by design.
- UI changes (admin settings, checkout payment choice, Turnstile widgets) were not opened in a browser during this audit; check visually after deploy.
- Production startup check needs `RAZORPAY_WEBHOOK_SECRET` as well as the Razorpay key pair. Add all three before starting the production backend.

---

## 5. Readiness Verdict

Architecture, backend, frontend, database access and security are organized and coherent for production. The project is **not yet deployable** only because required third-party keys are missing and the working tree is not committed. After adding the keys above, setting Cloudflare/Render env values, and passing the live smoke test, it is ready for handover.
