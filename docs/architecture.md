# Bloom Blossom — System Architecture (Static Cloudflare Pages Frontend + Standalone Render Backend)

## 1. Repository Layout & Strict Boundary

```text
src/
├── app/                   # Next.js 16 App Router static/SSG pages (`output: 'export'`, zero API routes or Server Actions)
├── frontend/              # Storefront UI, client hydration wrappers, Tailwind v4, Cloudinary image loader & REST `apiFetch`
├── backend/               # Node-only business logic, Mongoose models, MSG91 + Google OIDC auth, RBAC admin APIs, Razorpay, Shiprocket, Cloudinary
├── server/                # Standalone Render Node HTTP server (`src/server/index.ts`, `src/server/router.ts`)
└── shared/                # Pure TypeScript domain DTOs, constants, formatting & pricing helpers (safe for client + server)
```

- **Frontend isolation:** `src/app/` and `src/frontend/` never import `mongoose`, `@/backend/*`, `next/headers`, `server-only`, or `'use server'`. All client API requests flow through `apiFetch` in `src/frontend/lib/api-client.ts` against `NEXT_PUBLIC_API_BASE_URL` with `credentials: 'include'`.
- **Backend isolation:** `src/backend/` and `src/server/` contain zero `next/*`, `@/frontend/*`, or `server-only` dependencies and compile cleanly to `dist-backend/` via `tsconfig.backend.json` + `scripts/build-backend.mjs`.

---

## 2. Production Split Deployment Topology

| Layer | Hosting / Service | Responsibility | Monthly Plan Target |
|---|---|---|---|
| **Static Frontend** | **Cloudflare Pages Free** (`out/`) | Prerendered SEO storefront (`generateStaticParams` for `/shop/[category]`, `/product/[slug]`, `/policies/[slug]`, `sitemap.xml`, `robots.txt`) + client-hydrated `/account`, `/checkout`, `/admin/dashboard/*`, `public/_headers` | `$0` |
| **DNS, Edge Security & Bot Defense** | **Cloudflare Free** + **Turnstile** | DNS routing (`www` -> Pages, `api` -> Render), TLS, edge caching, WAF/bot mitigation, Turnstile | `$0` |
| **Standalone API Server** | **Render Starter** (`dist-backend/server/index.js`) | Binds `0.0.0.0:$PORT`, `/health` & `/ready`, all `/api/*` REST routes, MongoDB Atlas queries, MSG91 OTP, Google OIDC PKCE, RBAC Admin REST API, Razorpay & Shiprocket webhooks | `$7/mo` |
| **Database** | **MongoDB Atlas Flex** | Collections for products, categories, hampers, coupons, reviews, users, carts, wishlists, orders, payments, shipments, webhooks, audit logs, rate limits, sessions | `$8–$15/mo` target |
| **Media CDN** | **Cloudinary** | Product/category/banner/review assets served with custom Next image loader (`src/frontend/lib/cloudinary-loader.ts`) | `$0` free allowance |

---

## 3. Static SEO + Debounced Rebuild Hook

1. During `npm run build`, `src/frontend/lib/static-catalog.ts` fetches publishable public data (only public DTOs; no secrets or `costPrice`) from `CATALOG_BUILD_API_URL/api/catalog/export` (or `NEXT_PUBLIC_API_BASE_URL/api/catalog/export`) to generate static `/product/[slug]`, `/shop/[category]`, and `sitemap.xml` pages. When no build API URL is available, a clean static shell (`/product/catalog-sync`, core category routes, legal policies) renders safely without failing the build.
2. Live inventory counts, pricing validation, store status, cart/wishlist sync, and customer reviews refresh client-side from Render on mount.
3. Admin mutations (`products`, `categories`, `hampers`, `content`, `settings`, `seed`, `catalog/rebuild`) call `invalidateCacheTags(...)` and enqueue a **20-second debounced POST** (`scheduleCloudflarePagesRebuild` in `src/backend/cache/ttl-cache.ts`) to `CLOUDFLARE_DEPLOY_HOOK_URL` when configured.

---

## 4. Cross-Origin Security & Session Cookies

- **Single-Domain Proxy (Production default — Recommended):** Host everything on one domain (`https://www.bloomblossom.in`). The Cloudflare Pages Function `functions/api/[[path]].ts` forwards `/api/*` to the Render backend configured in `BACKEND_ORIGIN`. Browser calls use same-origin `/api/*` (`NEXT_PUBLIC_API_BASE_URL` is empty). Cookies are first-party. The admin dashboard is on the same domain at `/admin` — not a separate subdomain. Render needs `ALLOWED_ORIGINS=https://www.bloomblossom.in,https://bloomblossom.in`, `CLOUDFLARE_PROXY_ENABLED=true` and `TRUST_X_FORWARDED_HOST=true`.

- **Optional Split Domain:** Host frontend on `https://www.bloomblossom.in` (Cloudflare Pages) and backend on `https://api.bloomblossom.in` (Render behind Cloudflare). Same-site sibling subdomains keep `bb_customer` (`HttpOnly; SameSite=Lax; Secure` in production) and `bb_admin` (`HttpOnly; SameSite=Strict; Secure` in production) working natively in Safari/Chrome. Set `NEXT_PUBLIC_API_BASE_URL=https://api.bloomblossom.in` and leave `BACKEND_ORIGIN` empty on Cloudflare Pages.
- **CORS Allowlist (`src/backend/security/cors.ts`):** Matches request `Origin` against `ALLOWED_ORIGINS`, `NEXT_PUBLIC_APP_URL`, `RENDER_EXTERNAL_URL`, and `CF_PAGES_URL` (`Vary: Origin`, `Access-Control-Allow-Credentials: true`; never `*`). Preflight `OPTIONS` for unknown origins returns `403`.
- **Headers (`public/_headers`):** Generated automatically before `next build` by `scripts/sync-cloudflare-headers.mjs` so CSP `connect-src` matches `NEXT_PUBLIC_API_BASE_URL` while applying strict HSTS, `X-Frame-Options: SAMEORIGIN`, immutable caching on `/_next/static/*`, and `X-Robots-Tag: noindex, nofollow, noarchive` + `Cache-Control: no-store` on `/admin*`, `/account*`, and `/checkout*`.
