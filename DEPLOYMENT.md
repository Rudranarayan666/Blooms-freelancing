# Deployment Guide (Render + Cloudflare + MongoDB Atlas + Cloudinary)

## Architecture Summary

This codebase is a unified **Next.js 16 (App Router + Server Actions + API Route Handlers)** application backed by:
- **MongoDB Atlas** (`MONGODB_URI`) for catalog, orders, customer profiles, and site content
- **Cloudinary** (`CLOUDINARY_*`) for product, category, and banner images
- **Firebase Phone Auth** (`NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_*`) for OTP login
- **Razorpay** (`RAZORPAY_*`) for prepaid online checkout

> **Important Note on Cloudflare Pages vs Render:**
> Standard static **Cloudflare Pages** (`output: 'export'`) alone cannot execute Next.js Server Actions (`/admin/dashboard/actions.ts`), Node.js `mongoose`, or `firebase-admin` API routes.
> For the fastest, zero-rewrite production deployment using Cloudflare + Render:
> 1. **Run the Next.js Web Service on Render** (`npm ci && npm run build`, start `npm start`, Health Check Path `/api/health`) — or split Cloudflare OpenNext (`@opennextjs/cloudflare`) if migrating Server Actions/SSR loaders strictly behind REST APIs on Render later.
> 2. **Front your custom domain via Cloudflare DNS & Proxy** (`Proxied` orange cloud) for edge caching, DDoS protection, SSL, and optional consent-gated **Cloudflare Web Analytics** (`NEXT_PUBLIC_CLOUDFLARE_BEACON_TOKEN`).

---

## Required Environment Variables (Set in Render Dashboard)

- `NEXT_PUBLIC_APP_URL` — Public HTTPS origin (e.g. `https://bloomblossom.in`)
- `MONGODB_URI` — MongoDB Atlas connection string (add Render outbound IPs or Atlas network rules)
- `SESSION_SECRET` — Long random string (`>= 32` chars) for HMAC-signing Admin & Customer cookies
- `ADMIN_PASSWORD_HASH` — bcrypt hash (`$2b$...`) for `/admin` login
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`
- `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `NEXT_PUBLIC_CLOUDFLARE_BEACON_TOKEN` *(optional — only loaded after explicit Cookie Banner consent)*

## First Deploy Checklist

1. Ensure Render Health Check Path is set to `/api/health`.
2. Add your production domain to Firebase Console -> Authentication -> Authorized Domains so Phone OTP works cleanly.
3. Configure Razorpay Webhook URL to `https://<your-domain>/api/webhooks/razorpay` subscribing to `payment.captured`, `payment.failed`, and `refund.processed`.
4. Sign into `/admin`, verify dashboard connectivity, and run **Seed catalogue to database** once (safe: uses `$setOnInsert` so future edits are never overwritten).
