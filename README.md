# Bloom Blossom — Boutique Ecommerce Platform

Handmade bouquet and gifting boutique based in Thane, India. Built by **TECHRICIATE**.

## Tech Stack

- **Storefront & Admin UI:** Next.js 16 static export (`output: 'export'`), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, lucide-react
- **Backend API:** Standalone Node.js HTTP server (`src/server/index.ts`, `src/server/router.ts`) compiled to `dist-backend/`
- **Database:** MongoDB Atlas + Mongoose 9 (`src/backend/database/`)
- **Customer Auth:** MSG91 Phone OTP + Google OIDC (PKCE), signed `HttpOnly` session cookies
- **Admin Auth:** Bcrypt password + RBAC (`owner` / `admin` / `staff`) + signed `HttpOnly` session cookie
- **Payments:** Razorpay prepaid checkout (full or partial advance when enabled by admin), webhooks + reconciliation
- **Shipping:** Shiprocket controlled dispatch, tracking sync and webhook
- **Media:** Cloudinary (signed uploads, validation, cleanup)

## Project Structure

```text
src/
├── app/          # Static Next.js pages (storefront + /admin dashboard UI)
├── frontend/     # React UI, client API helpers, Tailwind components
├── backend/      # Server-only business logic, Mongoose models, REST handlers
├── server/       # Standalone Render HTTP server & router
└── shared/       # Pure TypeScript types, constants, helpers
functions/        # Cloudflare Pages Function: single-domain /api/* proxy
public/           # _headers, _routes.json, logo assets
docs/             # Architecture, API contracts, deployment, audits
tests/            # Node test runner unit, security and handler suites
```

See [docs/architecture.md](docs/architecture.md) for details.

## Environment Setup

Copy `.env.example` to `.env` and fill in credentials. **Never commit `.env` or other secret files.**

- `.env` — production values (single-domain Cloudflare Pages + Render).
- `.env.development` — local development values (`NEXT_PUBLIC_API_BASE_URL=http://localhost:4000`, `NEXT_PUBLIC_APP_URL=http://localhost:3000`).

### Generating an Admin Password Hash

```bash
node hash-password.js YourStrongPassword
```

Paste the generated `$2b$...` hash into `ADMIN_PASSWORD_HASH` in `.env`.

## Local Development

```bash
npm install
npm run backend:dev   # API on http://localhost:4000 (loads .env)
npm run dev           # Storefront on http://localhost:3000 (loads .env + .env.development)
```

Open `http://localhost:3000` (storefront) or `http://localhost:3000/admin` (admin).

### Useful Scripts

- `npm run dev` — Next.js dev server
- `npm run backend:dev` — Standalone backend in watch mode
- `npm run backend:build` — Compile backend to `dist-backend/`
- `npm run backend:start` — Run compiled backend
- `npm run build` — Sync Cloudflare headers + static Next.js export (`out/`)
- `npm run lint` — ESLint
- `npm test` — Unit, security and API handler suites
- `npm run test:all` — All tests (integration tests skip without a local DB config)
- `npm run seed` — Seed categories, products and default site content
- `npm run catalog:preview` / `npm run catalog:import` — Catalog import tools

## Deployment

Production runs on **Cloudflare Pages Free** (static `out/` + `/api/*` proxy Function) and **Render Starter** (API). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md](docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md).
