# Bloom Blossom — Security & Verification Test Report (`docs/SECURITY_TEST_REPORT.md`)

All checks below ran after the final code changes on the current repository state.

## 1. Static Analysis, Linting & Production Build

| Check | Command | Outcome | Notes |
|---|---|---|---|
| Next.js Route Typegen | `npx next typegen` | **Passed** (exit `0`) | Regenerated route validator types cleanly |
| TypeScript Strict Check | `npx tsc --noEmit` | **Passed** (exit `0`) | Zero errors |
| ESLint | `npm run lint` | **Passed** (exit `0`) | Zero errors, zero warnings |
| Production Build | `NODE_USE_ENV_PROXY=1 npx next build --webpack` | **Passed** (exit `0`) | Executed outside sandbox for Google Fonts (`Assistant`) fetch; compiled `37/37` pages + `ƒ Proxy (Middleware)` |
| Dependency Scan | `npm audit --json` | **0 Critical / 4 High** | Executed outside sandbox; 4 transitive High advisories in unused `@firebase/firestore -> @grpc/grpc-js <1.13.6` (via `firebase@12.16.0`) |

---

## 2. Automated Offline Security & Commerce Suites (`npm test`)

Command: `npx tsx --conditions=react-server --test tests/storefront.test.ts tests/security-core.test.ts tests/security-hardening.test.ts tests/api-handlers.test.ts tests/stage*.test.ts`

- **Result:** **60 / 60 passed** (`0` failed, `0` skipped)

Key Verified Cases:
- Token signing rejects tampering, missing `jti`, future `iat`, wrong domain prefix, and weak/missing production secrets (`security-core.test.ts`, `security-hardening.test.ts`).
- `ALLOW_DEMO_AUTH` rejected outside `NODE_ENV=development` (`security-hardening.test.ts`).
- Untrusted `x-forwarded-for`, `cf-connecting-ip`, `x-vercel-forwarded-for`, `x-real-ip`, `x-forwarded-host`, and `sec-fetch-site: same-site` rejected unless platform trust flags enabled (`security-core.test.ts`, `security-hardening.test.ts`).
- Origin checks, unbounded JSON body rejections (`413`), malformed JSON (`400`), unauthenticated `/api/upload` (`401`), `/api/newsletter` unauth unsubscribe (`401`), malformed `CRON_SECRET` (`401`/`503`), and Turnstile challenge enforcement (`403`) (`api-handlers.test.ts`, `security-hardening.test.ts`).
- PNG decompression bomb (`12000x12000`) rejected, SVG-in-PNG magic-byte spoofing rejected, review image product-folder / foreign-cloud URLs rejected, `escapeCsvCell` whitespace-formula bypass neutralized, `safeExternalHttpsUrl` blocks `javascript:` (`stage7-media-engagement.test.ts`, `security-hardening.test.ts`).
- COD strictly forbidden; Razorpay signature, webhook raw-body HMAC, capture-helper state machine, Shiprocket token cache + retry, hamper zone rules, and order lifecycle matrix verified (`stage3`–`stage9`).

---

## 3. Live MongoDB Atlas Integration Suites

Command: `npx tsx --conditions=react-server --env-file=.env.local --test tests/integration-*.test.ts` (executed against live Atlas with isolated `__sec_*`/`BB*` test records cleaned up in `finally` blocks)

- **Result:** **23 / 23 passed** (`0` failed, `0` skipped)

Key Verified Cases:
- Concurrent inventory reservation (`8` parallel checkouts against `3` units -> strictly `3` succeed, `5` fail cleanly, stock ends at `0` with `inStock: false`) (`integration-db-concurrency.test.ts`).
- End-to-end live DB checkout pricing, coupons, Mumbai/Thane fresh-flower check, idempotency, cancellation stock release (`integration-e2e-db.test.ts`).
- Startup critical unique index enforcement (`integration-indexes.test.ts`).
- Order expiration, concurrent single-release reconciliation, legacy expiry, and DB-failure rollback (`integration-order-expiry.test.ts`).
- Late Razorpay capture stock recovery/refund-flagging, duplicate checkout key idempotency, refund attempt recovery, and full refund lock clearing (`integration-payment-recovery.test.ts`, `integration-razorpay-db.test.ts`, `integration-webhook-capture.test.ts`).
- Customer B blocked from reading Customer A's order; deleted account sets `RevokedSubject` tombstone and scrubs PII (`uid: null`, `phone: 'deleted'`, `pincode: '000000'`); `prepaid-whatsapp` blocked when Razorpay enabled; active pending order counts toward coupon `perCustomerLimit`; mismatched `payment.authorized` webhook never triggers `/capture`; `NaN` refund rejected; unpaid Shiprocket dispatch rejected & `delivered` regression blocked (`integration-security-db.test.ts`, `integration-shiprocket-db.test.ts`).

---

## 4. Live Production Server HTTP Smoke Probe

Executed via `http-smoke.mjs` against `next start -p 3199` connected to Atlas:
- **Result:** **20 / 20 checks passed**
- Verified `/api/health` (`200`, omits `services` inventory in production), `/api/catalog` (`200`), `/api/cart/quote` (`200`), `/api/hampers` (`200`), unauthenticated `/api/orders`, `/api/customer/profile`, `/api/checkout`, `/api/upload` (`401`), missing/cross-origin `/api/checkout` (`403`), invalid Razorpay/Shiprocket webhooks (`401`), `/admin/dashboard/*` redirects (`307 -> /admin`), and storefront SSR routes `/`, `/shop`, `/build-hamper`, `/about` (`200`).

---

## 5. Control Matrix

| Security Control | Implementation Status | Test Status | Remaining Risk | Required Manual Action |
|---|---|---|---|---|
| Customer Firebase OTP & HMAC Sessions | Implemented (`customer-auth.ts`, `verify/route.ts`) | Offline + DB verified (`security-core`, `security-hardening`, `integration-security-db`) | No live OTP SMS / browser E2E run in test harness | Add production domain in Firebase Authorized Domains; verify live SMS quota |
| Admin Auth, Brute-Force Lockout & Rotation | Implemented (`admin-auth.ts`, `admin/actions.ts`, `admin-token.ts`) | Verified in offline token tests & HTTP probe | Single shared password (no TOTP MFA) | Rotate `SESSION_SECRET` (`.env.local` currently 23 chars -> use 32+ random bytes) & set strong bcrypt `ADMIN_PASSWORD_HASH` |
| Revoked Session Rejection (`jti` / Deleted Tombstone) | Implemented across pages, actions, `/api/upload`, `getCustomerSession` | Verified (`integration-security-db`, `/api/upload` 401 checks) | Minimal stale window on `src/proxy.ts` edge pre-check (blocked immediately inside layout/actions) | None |
| CSRF & Origin Validation | Implemented (`requireExplicitOrigin: true`, strict `sec-fetch-site`) | Verified (`security-core`, `security-hardening`, `api-handlers`, HTTP smoke) | None | Set `NEXT_PUBLIC_APP_URL` to exact production HTTPS domain |
| Distributed Rate Limiting & Proxy Header Trust | Implemented (`rate-limit.ts` + TTL + `VERCEL`/`CF`/`TRUST_X_REAL_IP`) | Verified (`security-core`, integration fallback verified) | Memory fallback used only if MongoDB disconnected | Set `VERCEL=1` (automatic on Vercel) and leave `CLOUDFLARE_PROXY_ENABLED=false` unless origin firewall locked |
| Prepaid Razorpay Security & Atomic Refunds | Implemented (`payment-service.ts`, `razorpay.ts`) | Signature, mock HTTP, and Atlas DB recovery/webhook tests passed | External live Razorpay test/live merchant credentials not tested against real Razorpay servers | Supply live/sandbox `RAZORPAY_*` keys, enable Auto-Capture, configure webhook URL + events, run ₹1 live transaction |
| Manual-Dispatch Shiprocket Security | Implemented (`shipment-service.ts`, `shiprocket.ts`) | Mock HTTP & Atlas dispatch/webhook tests passed | External live Shiprocket API not invoked (missing creds locally) | Configure `SHIPROCKET_*` creds & webhook token; verify test pickup/AWB |
| Media Upload & Review Cloudinary Isolation | Implemented (`cloudinary.ts`, `upload/route.ts`, `schemas.ts`) | Magic-byte, bomb dimension, and folder-isolation tests passed | Unauthenticated CDN URL viewing relies on Cloudinary public URL model | Verify Cloudinary credentials in Vercel; ensure existing storefront images sit under approved folders |
| CSP, Security Headers & Data Privacy | Implemented (`next.config.mjs`, `order-service.ts`, `format.ts`) | CSP/header config built; CSV/PII deletion DB-verified | CSP currently retains `'unsafe-inline'` for Next hydration compatibility; Sentry error sink not wired | Configure Vercel Log Drains / Sentry DSN; configure MongoDB Atlas PITR backups & IP allowlist |
| Dependency Vulnerabilities | Audited (`npm audit --json`) | Scan ran against public registry (`0` critical, `4` high transitive) | `firebase@12.16.0` includes vulnerable `@grpc/grpc-js` via unused `@firebase/firestore` | Evaluate `firebase@13.5.0` upgrade in a staging pass; enable Dependabot on GitHub |
