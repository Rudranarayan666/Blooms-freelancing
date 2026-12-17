# Bloom Blossom — Master Project & Architecture Audit

> **Historical baseline (pre-split).** This audit shows the state before Stages 3–10 and the Cloudflare Pages + Render split. File paths such as `src/app/api/*` and Firebase Admin refer to removed code. For current state, see `docs/FINAL_PROJECT_AUDIT.md` and `docs/architecture.md`.

**Repository:** `https://github.com/Rudranarayan666/Blooms-freelancing`  
**Workspace Path:** `Blooms-freelancing/` (`main` branch baseline `caa66f2`)  
**Audit Method:** Direct code inspection, test execution (`npm test`, `tsc`, `eslint`), dependency audit (`npm audit --json`), and headless Edge baseline capture.

---

## 1. Existing Working Functionality

1. **Storefront UI & Customer Flows (`src/app/(storefront)/*`, `src/frontend/*`):**
   - Home (`/`, SSR `force-dynamic`), Shop & Category filtering (`/shop`, `/shop/[category]`), Product Detail (`/product/[slug]`), Custom Hamper Engine (`/build-hamper`), Gift Finder (`/gift-finder`), Checkout (`/checkout`), Account (`/account`), About (`/about`), Contact (`/contact`), Policies (`/policies/[slug]`).
   - Preserved visual tokens in `src/app/globals.css`: `#FFFFFF`, `#F6EBF1`, `#121212`, `#E5005A`/`#C8004E` accessible contrast, `#54263D`, `#FDF4F7`, `Assistant` Google Font.
2. **Backend Modular Services (`src/backend/*`):**
   - **Database:** MongoDB Atlas + Mongoose 9 across 20 models (`src/backend/database/models.ts`) with idempotent startup index verification (`src/backend/database/indexes.ts`) and optional transaction wrapper (`withOptionalTransaction`).
   - **Payments (`src/backend/payment/*`):** Server-side pricing (`priceCartItems`), integer paise Razorpay order creation, HMAC-SHA256 payment & webhook signature verification, capture verification (`ensureRazorpayPaymentCaptured`), atomic refund lock, webhook deduplication (`WebhookEventModel`), and `/api/internal/reconcile-payments`. Normal COD is strictly absent (`checkoutPayloadSchema` allows only `razorpay` | `prepaid-whatsapp`).
   - **Shipping (`src/backend/shipping/*`):** Manual-dispatch Shiprocket integration requiring explicit `dispatchApproved` flag before pushing shipments, AWB sync, tracking webhook (`/api/webhooks/shiprocket`), and Mumbai/Thane vs Pan-India zone rules (no automated driver/fleet/slot dispatch).
   - **Media (`src/backend/media/cloudinary.ts`, `src/app/api/upload/route.ts`):** Server-side Cloudinary signing/uploads, magic-byte validation (`JPEG`/`PNG`/`WebP`, 5 MB max), purpose folder isolation, and product-deletion asset cleanup.
   - **Security:** `jti` token revocation (`RevokedTokenModel`, `RevokedSubjectModel`), distributed Mongo-backed rate limiting (`RateLimitModel`), Firebase Admin token verification (`/api/auth/verify`), same-origin metadata guard (`isAllowedOrigin`), CSP/security headers (`next.config.mjs`).
3. **Catalog Asset Pipeline (`Website-20261213T085647Z-1-001/`):**
   - `35` products and `9` categories normalized in `catalog-manifest.json`; `115` unique WebP assets uploaded to Cloudinary; `33` products published, `2` inactive price-conflict drafts (`premium-silk-chocolate-jewellery`, `regular-chocolate-jewellery`), and `1` out-of-stock active SKU (`mens-eidi-hamper`).

---

## 2. Incomplete & Missing Functionality

1. **Client Drive Folder (`client-reference/bloom-blossom-drive/`):** Not yet present in the workspace on disk (`False`). Protected now via `.gitignore` entries (`client-reference/`, `client-reference/bloom-blossom-drive/`).
2. **Cloudflare Pages + Render Compatibility Layer:**
   - No CORS preflight/response wrapper (`ALLOWED_ORIGINS`) on `/api/*` for cross-origin static frontend deployments.
   - `src/app/admin/dashboard/actions.ts` relies on Next.js Server Actions tied to unified SSR hosting.
3. **Advanced Admin Catalog, Cost & RBAC Controls:**
   - `ProductSchema` lacks internal `costPrice` (owner/admin-only, never exposed publicly), structured `variants`, `subcategories`, `tags`, `displayOrder`, `status` (`published | draft | archived`), and explicit discount fields.
   - `CategorySchema` lacks `parentSlug`, `featured`, and `showOnHomepage`.
   - `admin-auth.ts` authenticates via a single shared `ADMIN_PASSWORD_HASH` without `owner | admin | staff` RBAC roles or permission gating on financial/settings operations.
4. **Website Availability & Maintenance Modes:**
   - No `NORMAL` / `PAUSE_NEW_ORDERS` / `MAINTENANCE_MODE` control in `SiteSettingsSchema`, checkout backend enforcement, uncached status endpoint, or storefront maintenance page.
5. **Customer Onboarding, Address Fields, OTP Cooldown & Personalisation:**
   - `auth-modal.tsx` uses a `30`s OTP resend cooldown instead of `60`s; no dedicated `otp-provider.ts` server abstraction layer decoupling Firebase Auth.
   - `UserSchema` lacks explicit first-time onboarding split (`firstName` required, `lastName`/`email` optional without forcing delivery address) and persisted capped browsing history for logged-in personalisation.
   - `AddressSchema` lacks `addressLine2` and `deliveryInstructions`.
   - Homepage lacks category-aware lightweight personalisation shelves (`Continue Exploring`, `More from <Category>`, `You May Also Like`) gated on real browsing history.
6. **Partial-Payment Change Request (Feature-Flagged):**
   - Separate from original INR 43,000 scope and disabled by default (`partialPaymentEnabled: false`). Per-product advance settings, mixed-cart advance calculation, separate payment ledger (`UNPAID | PARTIALLY_PAID | PAID`), offline handover collection tracking, and Admin **Mark Balance Received** action are not yet implemented.

---

## 3. Architecture & Deployment Incompatibilities (Cloudflare Pages vs Render)

- **Core Finding:** A static `output: 'export'` build of the entire Next.js 16 repository **cannot execute** `force-dynamic` App Router pages, `next/headers`, Next.js Server Actions (`src/app/admin/actions.ts`, `src/app/admin/dashboard/actions.ts`), or `src/app/api/*` route handlers on Cloudflare Pages Free.
- **Technical Options:**
  - **Option A (True Split — CF Pages Static Frontend + Render Starter REST API):** Requires migrating dynamic SSR pages to build-time/CSR fetches, converting all Admin Server Actions (`src/app/admin/*actions.ts`) to authenticated cross-origin REST endpoints on Render, switching admin/customer cookies or bearer tokens for cross-site origin + explicit `ALLOWED_ORIGINS` CORS headers, and keeping dynamic SEO metadata limited to static/build-time routes.
  - **Option B (Unified Next.js 16 on Render Starter behind Cloudflare Proxy — Zero-Rewrite):** Keeps SSR SEO, Server Actions, same-origin `HttpOnly` cookies, and API handlers intact on Render Starter (`$7/mo`) behind Cloudflare Free DNS/CDN/WAF/Turnstile.
- **Action Taken in Codebase:** Document both transparently and add clean REST + strict allowlisted CORS (`ALLOWED_ORIGINS`) & `NEXT_PUBLIC_API_BASE_URL` readiness without breaking unified SSR/Server Actions.

---

## 4. Security & Dependency Audit Summary

- **Code Security Baseline:** Stage 1–9 hardening is active (distributed rate limits, token `jti` revocation, fail-closed prod secrets, Razorpay signature & capture enforcement, atomic stock reservation, magic-byte upload checks).
- **Gaps Identified for Remediation:**
  1. Single admin password without `owner / admin / staff` RBAC; staff cannot be separated from sensitive cost/refund/maintenance operations.
  2. Internal `costPrice` field does not yet exist with explicit public projection exclusion (`.select('-costPrice')` & DTO omission).
  3. CORS allowlist (`ALLOWED_ORIGINS`) absent for split CF Pages + Render topologies.
  4. OTP resend timer set to `30s` client-side instead of `60s`, and no Turnstile/SMS provider abstraction for non-Firebase future providers.
- **Dependency Audit (`npm audit --json`):**
  - `0` critical, `4` high severity (all transitive via `firebase` -> `@firebase/firestore`, `@firebase/firestore-compat`, `@grpc/grpc-js`; Firestore itself is unused in our auth-only `firebase/auth` integration).

---

## 5. Database & Integration Issues

- **MongoDB Indexes:** `connectToDatabase()` runs `ensureDatabaseIndexes()` once per process via `createIndexes()` (safe, never drops indexes). Ensure additive fields (`costPrice`, `variants`, `subcategories`, `tags`, `displayOrder`, `status`, `partialPaymentEnabled`, `browsingHistory`, `paymentLedger`, `storeMode`) remain strictly backward-compatible with existing 35 products.
- **Production vs Local Env Mismatch:** Previously noted Vercel preview points to legacy DB without updated local `.env.local` values (`MONGODB_URI`, `CLOUDINARY_*`, etc.). Production Render setup requires full env population before go-live.

---

## 6. UI/UX & Baseline Findings

- **Baseline Suite:** `npm test` (`60/60`), `npx tsc --noEmit` (pass), `npm run lint` (pass).
- **Visual Baseline (`scratch/baseline/`):**
  - Desktop `1440x900` (`/`, `/shop`, `/product/jhumka-and-bangles-hamper-2-row`, `/build-hamper`, `/admin`) renders crisp Cloudinary product photography and clean spacing.
  - Hero right showcase panel shows `"BLOOM BLOSSOM STUDIO"` fallback icon when `SiteContent.heroImage` is empty.
  - Mobile headless screenshots with OS Chromium window sizing need CDP `Emulation.setDeviceMetricsOverride` for exact `390x844` / `430x932` pixel verification + `html { overflow-x: clip; }` guard to verify zero horizontal scroll.

---

## 7. Recommended Implementation Sequence

1. **Phase 1–2 (Completed):** Audit docs, `.gitignore` protection for `client-reference/`, Drive/manifest accounting, baseline captures.
2. **Phase 3:** Explicit allowlisted CORS + `NEXT_PUBLIC_API_BASE_URL` readiness + Cloudflare/Render architecture docs.
3. **Phase 4–5:** Product/Category additive schema extensions (`costPrice`, variants, tags, subcategories, display order, `status`), Admin RBAC (`owner`/`admin`/`staff`) & audit logs, Application Store Modes (`NORMAL`/`PAUSE_NEW_ORDERS`/`MAINTENANCE_MODE`), Admin UI updates.
4. **Phase 6:** OTP provider abstraction + `60s` resend cooldown, customer first-time profile onboarding & extended address fields, capped/isolated browsing personalisation (`Continue Exploring`, `More from ...`, `You May Also Like`).
5. **Phase 7:** Feature-flagged Partial-Payment CR (`partialPaymentEnabled: false` default) with ledger, mixed-cart math, Admin **Mark Balance Received**, and customer balance breakdown.
6. **Phase 8–9:** Automated security/logic test suite additions, `tsc`/`eslint`/`npm test`/`next build --webpack`, CDP mobile/desktop screenshot regression comparison, and complete handover docs.
