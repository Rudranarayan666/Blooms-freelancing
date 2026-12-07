# Bloom Blossom — Boutique Ecommerce Platform

Welcome to **Bloom Blossom** (developed by **TECHRICIATE**), a full-stack Next.js e-commerce application for a handmade bouquet and gifting boutique based in Thane, India.

## Tech Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Framer Motion
- **Backend & API:** Next.js Route Handlers (`src/app/api/*`), Server Actions (`src/app/admin/**/actions.ts`), Zod validation
- **Database:** MongoDB via Mongoose (`src/backend/database/`)
- **Customer Auth:** Firebase Phone OTP (`src/frontend/features/auth/`) + Firebase Admin SDK (`src/backend/auth/`) + signed `httpOnly` session cookies
- **Admin Auth:** Bcrypt password verification + signed expiring `httpOnly` session cookies
- **Media Storage:** Cloudinary (`src/backend/media/cloudinary.ts`)

## Project Structure

This repository uses a `src/`-based **Modular Monolith** architecture. See [docs/architecture.md](docs/architecture.md) for the complete layer breakdown, dependency rules, and server-only boundaries.

## Environment Variables Setup

Copy `.env.example` to `.env` (or `.env.local`) and fill in your credentials. **Never commit `.env`, `.env.*`, or Firebase service account JSON files.**

### Generating an Admin Password Hash

```bash
node hash-password.js YourStrongPassword
```

Paste the generated `$2b$...` hash into `ADMIN_PASSWORD_HASH` in `.env`. (Escape `$` as `\$` if your `.env` parser performs variable expansion.)

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` (storefront) or `http://localhost:3000/admin` (admin dashboard).

### Useful Scripts

- `npm run dev` — Start the Next.js development server
- `npm run build` — Run TypeScript typechecking and production build
- `npm run start` — Start the production server
- `npm run lint` — Run ESLint across the repository
- `npm test` — Run unit, security, and API handler test suites (`tsx --conditions=react-server`)
- `npm run seed` — Seed categories, products, and default site content into MongoDB (`tsx --conditions=react-server scripts/seed-db.ts`)
