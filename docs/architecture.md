# Bloom Blossom — Architecture Overview

Bloom Blossom uses a **Next.js App Router Modular Monolith** inside `src/`, keeping a single deployable Node.js application while strictly separating UI, feature modules, shared config/types, and server-only backend code.

## Directory Layout

```text
src/
├── proxy.ts               # Next.js 16 proxy guard redirecting unauthenticated /admin/dashboard/* requests
├── app/                   # Next.js App Router pages, layouts, thin Server Actions, and API routes
├── components/
│   ├── layout/            # Global shell (SiteHeader, Header, Footer, AnnouncementBar)
│   ├── shared/            # Reusable non-domain UI (Reveal, SectionHeading, MapEmbed, WhatsApp helpers)
│   └── ui/                # shadcn/ui primitives
├── features/              # Feature-oriented client modules & domain UI
│   ├── admin/             # Admin login & dashboard forms/tables/controls
│   ├── auth/              # Firebase client OTP initialization & AuthModal
│   ├── cart/              # CartContext + AddToCart / CartButton / CartDrawer
│   ├── catalog/           # Storefront hero, category chips, product cards/grid/gallery, search
│   ├── checkout/          # Checkout client UI
│   └── contact/           # Contact form
├── server/                # Server-only modules (`import 'server-only'`)
│   ├── auth/              # Admin & customer HMAC session signing/verification
│   ├── database/          # Mongoose connection & schemas
│   ├── integrations/      # Firebase Admin SDK & Cloudinary adapters
│   ├── security/          # Bounded in-memory rate limiting & client IP helpers
│   ├── seed/              # Canonical seed catalog data & DB seeding service
│   ├── services/          # Business & DB operations (catalog, orders, admin mutations)
│   └── validation/        # Zod schemas, image source & same-origin validation
├── config/                # env.ts (server-only feature flags), site.ts, policies.ts
├── lib/                   # Small isomorphic utilities (`cn`, `formatPrice`)
└── types/                 # Pure TypeScript domain types shared across client & server
```

## Key Architectural Rules

1. **Strict Client/Server Boundary:** All files under `src/server/` and `src/config/env.ts` import `'server-only'` so Next.js fails the build if any `'use client'` component attempts to import server secrets or Mongoose models.
2. **Pure Shared Types:** Shared TypeScript interfaces (`Product`, `Category`, `Order`, `CustomerSession`, `SiteContent`) live in `src/types/` with zero runtime or server-only imports.
3. **Thin Route Handlers & Server Actions:** `src/app/api/**` and `src/app/admin/**/actions.ts` handle request authentication, rate limiting, Zod validation, and `revalidatePath`, delegating business and database operations to `src/server/services/*`.
4. **Path Alias:** `@/*` resolves strictly to `./src/*` in `tsconfig.json`.
