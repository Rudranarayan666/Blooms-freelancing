# Bloom Blossom — Monthly Infrastructure Budget & Architecture Cost Policy

**Last Updated:** 2026-12-13  
**Budget Targets:**  
- **Ideal Monthly Target:** **$20.00 / month** (recurring infrastructure + OTP)  
- **Maximum Approved Monthly Ceiling:** **$25.00 / month**

> This document separates **actual current costs** (verified active accounts) from **estimated production costs** (published vendor pricing) and separates **recurring infrastructure** from **per-transaction business fees**.

---

## 1. Approved Service Configuration (Estimated vs. Actual)

| Service | Approved Tier / Plan | Actual Current Cost (Dev / Setup) | Estimated Monthly Production Cost | Billing Model & Cap Notes |
|---|---|---|---|---|
| **Cloudflare DNS / Proxy / CDN** | Free Plan | **$0.00** (active) | **$0.00** | Unlimited CDN bandwidth within Cloudflare Self-Serve policy |
| **Cloudflare Pages** | Free Plan | **$0.00** | **$0.00** | Free tier: unlimited bandwidth, 500 builds/month *(see Section 2)* |
| **Cloudflare Turnstile** | Free Plan | **$0.00** | **$0.00** | Unlimited challenges/verifications, up to 20 widgets, 10 hostnames/widget |
| **Render Web Service** | Starter (`0.5 vCPU`, `512 MB RAM`) | **$0.00** (not yet deployed) | **$7.00** | Fixed always-on compute (Hobby workspace `$0/mo`; extra bandwidth billed if exceeded) |
| **Render Cron / Cloudflare Cron** | Cloudflare Workers Cron *(preferred `$0`)* or Render Cron (`$1 min`) | **$0.00** | **$0.00 – $1.00** | Prefer Cloudflare Worker Cron Trigger (`100k req/day` free) over Render's `$1/mo` minimum cron |
| **MongoDB Atlas** | Setup on **M0 Free** → Production **Flex** (`5 GB`) | **$0.00** (M0 Free active) | **$8.00 – $15.00** | Flex is `$0.011/hr` (~`$8/mo` base), scaling by ops/storage (hard tier cap `$30/mo`; stay in `$8–$15` band) |
| **Cloudinary** | Free Plan | **$0.00** (active) | **$0.00** | Must remain within Free monthly credit allowance |
| **OTP Provider (Production)** | **2Factor.in** or **MSG91** *(replacing Firebase Phone Auth)* | **$0.00** (Firebase Spark test) | **$1.10 – $2.50** *(est. 500–1,000 OTPs)* | Prepaid INR credit wallet (`~₹0.18–₹0.25/SMS` + 18% GST). See Section 3 |
| **Total Recurring Infrastructure** | — | **$0.00 / month actual** | **$16.10 – $24.50 / month est.** | Within `$20` ideal target at launch (`~$16–$18`); under `$25` ceiling |

---

## 2. Architecture Comparison: Cloudflare Pages + Render vs. Unified Render Behind Cloudflare

Per the architectural evaluation rule, we compared splitting the frontend onto **Cloudflare Pages** against running the existing unified Next.js 16 application on **Render Starter** behind **Cloudflare**. **No architectural rewrite has been made yet pending project-owner approval.**

### What the Current Codebase Uses (`src/`)
- Storefront routes (`/`, `/shop`, `/product/[slug]`, `/build-hamper`, `/checkout`, `/account`) are **`force-dynamic` Next.js 16 Server Components** reading directly from MongoDB (`mongoose`).
- The `/admin/dashboard/*` panel executes **Next.js Server Actions** (`src/app/admin/dashboard/actions.ts`).
- Authentication relies on same-origin **`HttpOnly` signed cookies** (`bb_customer`, `bb_admin`) enforced by `src/proxy.ts` and API routes.

### Comparison Matrix

| Dimension | Option A: Static Cloudflare Pages (Frontend) + Render (API Backend) | Option B: Unified Next.js 16 on Render Starter Behind Cloudflare Proxy/CDN |
|---|---|---|
| **Monthly Hosting Cost** | `$0` (Pages) + `$7` (Render Starter API) = **$7.00 / month** | **$7.00 / month** (Render Starter) + `$0` (Cloudflare Proxy/CDN/Turnstile) = **$7.00 / month** |
| **Code Restructuring Required** | **High.** `output: 'export'` breaks SSR `force-dynamic`, `generateMetadata`, Server Actions, and `mongoose`. Must rewrite `/admin/dashboard/actions.ts` into REST endpoints, convert SSR pages to client-fetched shells, and implement cross-origin CORS + `SameSite=None` cookie handling. *(Alternative `@opennextjs/cloudflare` duplicates SSR compute on Workers and risks Node TCP `mongoose` compatibility issues.)* | **None (`0` lines rewritten).** Preserves all verified payment, inventory, auth, and admin workflows as-is. |
| **SEO & Social Previews** | Degrades if product pages (`/product/[slug]`) become pure CSR without SSR metadata/JSON-LD, unless duplicated SSR is maintained. | Full dynamic SSR metadata, OpenGraph tags, canonical URLs, `sitemap.xml`, and `Product` JSON-LD out of the box. |
| **Security Posture** | Higher complexity: cross-domain cookies (`SameSite=None`) and duplicated CORS surface between Pages domain and Render API origin. | Tight same-origin `SameSite=Strict` (admin) / `SameSite=Lax` (customer) cookies, single origin guard (`isAllowedOrigin`), Cloudflare WAF/CDN in front. |
| **Maintenance Burden** | Two separate build pipelines, two env sets, double deployment drift risk. | Single GitHub `main` build/deploy (`npm ci && npm run build` → `npm run start`). |

**Recommendation:** Keep **Option B (Unified Next.js on Render Starter behind Cloudflare DNS/CDN/Turnstile)** at **$7/month total compute**, because splitting to Cloudflare Pages saves **$0/month** while requiring major refactoring and increasing auth/SEO maintenance risk. Only split static frontend assets to Cloudflare Pages later if Render Starter bandwidth/CPU approaches limits after traffic scales.

---

## 3. OTP Provider Evaluation: 2Factor.in vs. MSG91 vs. Firebase Auth

Currently, customer login uses **Firebase Phone Auth** (`src/backend/auth/firebase-admin.ts` and `src/frontend/features/auth/components/auth-modal.tsx`). Firebase Spark allows only `10 SMS/day` (test mode works free with test phone numbers), while production Blaze SMS pricing is higher per Indian verification and lacks a strict prepaid INR wallet stop.

### Verified Vendor Comparison (India OTP Traffic)

| Criterion | **2Factor.in** *(Preferred for Low/Medium Volume)* | **MSG91** | **Firebase Phone Auth (Current)** |
|---|---|---|---|
| **Published India Pricing (Est.)** | **~₹0.18 INR / delivered OTP** (+ 18% GST) | **₹0.25/SMS** (`5,000 SMS = ₹1,250 + GST = ₹1,475`), drops to `₹0.19–₹0.22` at higher packs | Spark: 10 SMS/day free; Blaze: usage-based telecom rates |
| **Billing Model** | **Pay-per-delivered-OTP**, prepaid INR credit wallet with manual top-up | Tiered prepaid credit packs (+ 18% GST), attempt/carrier-based deduction | Postpaid Google Cloud billing card |
| **TRAI DLT Requirement (India)** | Required (entity/template compliance; one-time operator DLT fee `~₹5,900` incl. GST for new entities) | Required (`~₹5,900` incl. GST one-time telecom registrar fee if new DLT entity) | Handled via Google's shared templates with stricter daily limits unless upgraded |
| **Prepaid Manual Wallet Control** | **Yes** — manual INR top-ups prevent runaway monthly bills | **Yes** — prepaid credit packs | No strict INR prepaid wallet cap by default |

**Recommendation:** Use **2Factor.in** for initial launch (smaller upfront recharge and pay-per-delivered-OTP billing) once TRAI DLT setup is ready, or **MSG91** if buying `15k+` SMS packs alongside multi-channel templates. **Firebase Spark** with configured test numbers (`10/day` quota) remains `$0` during pre-launch staging.

### Mandatory OTP Cost-Control Controls (Target Design)
Before switching production OTP sending away from test mode, implement all 7 controls:
1. **Cloudflare Turnstile** (`$0/mo`) verified server-side before dispatching any SMS.
2. **60-second resend cooldown** (upgrade current `30s` UI cooldown in `auth-modal.tsx` and enforce server-side timestamp lock).
3. **Per-phone rate limits** (e.g., max `3` OTP sends per phone per 15 minutes and max `5` per day via `distributedRateLimit`).
4. **IP-based rate limits** behind verified `cf-connecting-ip` (`CLOUDFLARE_PROXY_ENABLED=true`).
5. **Strict OTP expiry (`5` minutes) and max verification attempts (`5` tries)** per challenge before invalidation.
6. **100% backend OTP generation/verification** issuing the signed `HttpOnly` `bb_customer` session cookie.
7. **SMS usage tracking** (daily/monthly OTP counter persisted in MongoDB to alert well before wallet depletion or `$15`/`$20` thresholds).

---

## 4. Monthly Cost Control Guardrails (15 Rules)

1. Target total recurring infrastructure + OTP spend around **$20/month**.
2. Keep total recurring infrastructure + OTP spend strictly **below $25/month** unless explicitly approved.
3. Keep Cloudflare on the **Free** plan (`$0`); never activate paid Cloudflare plans without approval.
4. Keep Render strictly on **Starter (`$7/mo`)**; never upgrade instance size without evidence & approval.
5. Move production MongoDB from **M0 Free** to **Atlas Flex (`$8–$15/mo` target)** — never **M10+**.
6. Monitor MongoDB ops/sec, active connections, and storage weekly (`Atlas Metrics`).
7. Optimize DB reads using compound indexes (`src/backend/database/indexes.ts`, `.lean()` projections, and `getOrdersPaginated` / `queryCatalogPaginated`).
8. Cache public catalog/settings safely using Next.js `unstable_cache` + React `cache()` (`src/backend/catalog/catalog-service.ts`, `pricing-service.ts`).
9. Reuse singleton MongoDB connections via `connectToDatabase()` (`src/backend/database/mongodb.ts`) with `ensureDatabaseIndexes()` running once per process.
10. Keep Cloudinary image transformations capped (`width: 1400, height: 1400, crop: 'limit'`, `quality: 'auto'`, `fetch_format: 'auto'`) in `src/backend/media/cloudinary.ts` and `minimumCacheTTL: 86400` in `next.config.mjs`.
11. Avoid polling loops, uncached search regex scans without rate limits, and redundant thumbnail transformations.
12. **Do not add** Redis, separate worker servers, or paid APM/logging platforms (Datadog, Sentry paid, etc.). MongoDB `RateLimitModel` + `WebhookEventModel` + `RevokedTokenModel` already handle distributed state at `$0` extra server cost.
13. Avoid duplicate hosting (no running paid Vercel + Render simultaneously).
14. **Do not use MongoDB M10** (`~$57+/mo`) without written owner approval.
15. **Do not activate** paid automated backup add-ons, paid monitoring add-ons, or auto-scaling tiers without approval.

---

## 5. Third-Party Per-Transaction Costs (Excluded from `$20–$25` Hosting Budget)

These variable business expenses scale with sales orders and are tracked separately from recurring infrastructure:
- **Razorpay transaction fees** (standard payment gateway MDR % + GST per captured order)
- **Shiprocket courier shipping charges** (actual parcel weight/zone freight billed by courier)
- **Customer refunds, cancellations, and chargebacks**
- **One-time government/telecom TRAI DLT registration** (`~₹5,900` incl. GST, if registering a new sender ID/entity in India) and **domain renewal** (annual Hostinger `.in` renewal)
