# Bloom Blossom — Architecture Overview

Bloom Blossom uses a **Next.js 16 App Router Modular Monolith** inside `src/`, keeping a single deployable Node.js application while strictly separating UI, feature modules, shared config/types, and server-only backend code.

## Directory Layout

```text
src/
├── proxy.ts               # Next.js 16 proxy guard redirecting unauthenticated /admin/dashboard/* requests
├── app/                   # App Router entrypoints: (storefront)/ pages, admin/ dashboard, api/ REST handlers
│   ├── (storefront)/      # Customer-facing storefront pages (Route Group — URLs unchanged)
│   ├── admin/             # Admin login, thin Server Actions, and Admin Dashboard pages
│   └── api/               # REST & Webhook Route Handlers (/api/*)
├── frontend/              # Client-side UI modules (components, feature flows, client utilities)
│   ├── components/        # Reusable layout (`layout/`), shared UI (`shared/`), shadcn primitives (`ui/`)
│   ├── features/          # Domain UI (`account`, `admin`, `auth`, `cart`, `catalog`, `checkout`, `contact`, `wishlist`)
│   └── lib/               # UI utilities (`cn`, `formatPrice`)
├── backend/               # Server-only backend domains (`import 'server-only'`)
│   ├── admin/             # Admin metrics, operational updates, and admin audit trail
│   ├── auth/              # Admin & customer session verification (`admin-auth`, `customer-auth`, `firebase-admin`)
│   ├── catalog/           # Catalog queries, atomic inventory reservation, pricing/coupons, custom hamper engine
│   ├── config/            # Server environment/feature flags (`env.ts`)
│   ├── customers/         # Customer profile/address services and reviews/newsletter/contact engagement
│   ├── database/          # Mongoose connection (`mongodb.ts`), `models.ts`, `schemas/*`, and `seed/*`
│   ├── http/              # Uniform API JSON responses & `AppError` helpers (`api-response.ts`)
│   ├── media/             # Cloudinary signed uploads, magic-byte validation, asset cleanup (`cloudinary.ts`)
│   ├── orders/            # Persistent cart/wishlist, order creation, reorder & status transitions
│   ├── payment/           # Razorpay client, prepaid checkout, signature verification, webhooks, refunds (`razorpay.ts`, `payment-service.ts`)
│   ├── security/          # Distributed/memory rate limiter, origin/body guards, HMAC token signing (`hmac-token.ts`)
│   ├── shipping/          # Shiprocket client, manual dispatch, AWB generation, tracking & webhooks (`shiprocket.ts`, `shipment-service.ts`)
│   └── validation/        # Zod request & media validation schemas
└── shared/                # Isomorphic config & TypeScript contracts shared across frontend and backend
    ├── config/            # Public site settings (`site.ts`) & legal policies (`policies.ts`)
    └── types/             # Pure TypeScript domain contracts (`auth`, `catalog`, `commerce`, `order`, `site`)
```

## Key Architectural Rules

1. **Strict Client/Server Boundary:** All files under `src/backend/` (except `auth/admin-token.ts` and `security/hmac-token.ts` imported by `proxy.ts`) and `src/backend/config/env.ts` import `'server-only'`.
2. **Authoritative Server Pricing & Atomic Stock:** All prices, coupons, shipping fees, hamper bundles, and inventory deductions are recomputed and atomically enforced on the server.
3. **Controlled Prepaid & Dispatch Workflows:** Zero COD anywhere; Razorpay payment verification & webhook deduplication confirm payment before admin manually approves Shiprocket dispatch.
4. **API Coordination:** External and storefront JSON contracts are documented in [docs/API_CONTRACTS.md](./API_CONTRACTS.md).
