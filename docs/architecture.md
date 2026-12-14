# Bloom Blossom — System Architecture & Cloudflare/Render Compatibility

## 1. Modular Monolith Layout

```text
src/
├── app/                   # Next.js 16 App Router pages, Admin Server Actions & /api/* Route Handlers
├── frontend/              # UI components, providers, Tailwind CSS, client API utilities
├── backend/               # 'server-only' business logic, MongoDB models, Auth/RBAC, Razorpay, Shiprocket, Cloudinary
└── shared/                # Pure TypeScript domain types, constants, formatting & pricing helpers
```

---

## 2. Cloudflare Pages + Render Deployment Assessment (Honest Technical Reality)

The existing application is built on **Next.js 16 App Router** with `force-dynamic` Server Components, Next.js Server Actions (`src/app/admin/actions.ts`, `src/app/admin/dashboard/actions.ts`), `next/headers` cookie sessions, Mongoose (`MongoDB Atlas`), `firebase-admin`, Razorpay, Shiprocket, and Cloudinary.

| Deployment Option | Monthly Infra Cost Target | Compatibility with Current Codebase | Pros & Trade-Offs |
|---|---:|---|---|
| **Option A — Split Static Frontend (Cloudflare Pages Free) + API Backend (Render Starter)** | `$0` + `$7` (`~$7/mo` before Atlas Flex) | **Requires explicit SSR & Server Action -> REST migration** before enabling `output: 'export'` | Keeps static HTML/JS on Cloudflare Edge. However: (1) all `force-dynamic` SSR pages (`/`, `/shop`, `/product/[slug]`, `/account`, `/admin/dashboard/*`) must switch to client-side API fetching or webhook-triggered rebuilds; (2) all Server Actions in `src/app/admin/*actions.ts` must migrate to authenticated REST routes on Render; (3) cross-site `SameSite=None; Secure` cookies or Bearer tokens require custom domain sibling origins (e.g. `bloomblossom.in` + `api.bloomblossom.in`) to avoid third-party cookie blocking on iOS Safari. |
| **Option B — Unified Next.js 16 Node Runtime (Render Starter) behind Cloudflare Free Proxy/CDN** | `$7` (`~$7/mo` before Atlas Flex) | **100% Native Zero-Rewrite** | Preserves SSR SEO metadata/sitemaps, Server Actions, same-origin `HttpOnly; SameSite=Lax` cookies, zero split-cookie pitfalls, while Cloudflare proxies DNS, TLS, edge static asset caching (`_next/static/*`), WAF/Bot mitigation, and Turnstile. |

> **Never blindly set `output: 'export'` on this repository** — doing so would fail compilation on Server Actions and `force-dynamic` routes unless the migration steps above are completed first.

---

## 3. Split-Origin Readiness Added to This Codebase

To make **Option A** clean and non-fragile without disrupting **Option B**:
1. **Strict Allowlisted CORS (`src/backend/security/cors.ts` + `src/proxy.ts`):**
   - Reads comma-separated origins from `ALLOWED_ORIGINS` (plus `NEXT_PUBLIC_APP_URL`, `RENDER_EXTERNAL_URL`, `CF_PAGES_URL`).
   - Enforces `Access-Control-Allow-Origin: <matched-origin>` + `Access-Control-Allow-Credentials: true` + `Vary: Origin`. Never uses wildcard `*` with credentials.
   - Handles `OPTIONS` preflight cleanly via `handleCorsPreflight()` and rejects unlisted origins with `403`.
2. **Origin Validation (`src/backend/security/request-guards.ts`):**
   - Permits `sec-fetch-site: cross-site` / `same-site` **only** when the `Origin` header explicitly matches `ALLOWED_ORIGINS`.
3. **Configurable Client Fetch Layer (`src/frontend/lib/api-client.ts`):**
   - Supports `NEXT_PUBLIC_API_BASE_URL` (defaults cleanly to same-origin relative URLs when unset), and `next.config.mjs` includes `NEXT_PUBLIC_API_BASE_URL` in CSP `connect-src`.
4. **Remaining Migration Inventory (Required Only If Choosing Pure Static Export Option A):**
   - Replace `src/app/admin/actions.ts` + `src/app/admin/dashboard/actions.ts` with REST routes under `/api/admin/*`.
   - Convert dynamic pages (`/`, `/shop`, `/shop/[category]`, `/product/[slug]`, `/account`, `/build-hamper`, `/gift-finder`, `/admin/dashboard/*`) to static shell + CSR fetches against Render REST endpoints, OR build-time SSG (`generateStaticParams`) + webhook rebuilds for SEO product pages.
