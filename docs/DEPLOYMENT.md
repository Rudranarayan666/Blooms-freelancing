# Bloom Blossom — Production Deployment & Operations Guide (`docs/DEPLOYMENT.md`)

## Architecture & Hosting

- **Application:** Next.js 16 Modular Monolith hosted on **Vercel** (`https://bloomblossom.vercel.app/`).
- **Database:** MongoDB Atlas (replica set required for multi-document ACID transactions; conditional atomic stock fallback also supported).
- **Auth:** Firebase Phone OTP (client) + Firebase Admin SDK + signed `httpOnly` HMAC cookies (`bb_customer`, `bb_admin`).
- **Media:** Cloudinary (`bloom-blossom/products`, `categories`, `banners`, `reviews`).
- **Payments:** Razorpay Prepaid Orders + Webhook reconciliation (`NO COD`).
- **Shipping:** Shiprocket controlled dispatch (admin manual approval required before AWB generation).

## Required Environment Variables (Vercel Production)

Copy `.env.example` keys into Vercel Project Settings → Environment Variables (never commit secrets):

1. **Database:** `MONGODB_URI`
2. **Firebase Client & Admin:** `NEXT_PUBLIC_FIREBASE_*`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`
3. **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
4. **Razorpay:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
5. **Shiprocket:** `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION`, `SHIPROCKET_PICKUP_PINCODE`, `SHIPROCKET_WEBHOOK_TOKEN`
6. **Security:**
   - `SESSION_SECRET` (32+ random bytes)
   - `CUSTOMER_SESSION_SECRET` (separate 32+ random bytes)
   - `ADMIN_PASSWORD_HASH` (generated via `node hash-password.js <StrongPassword>`)
   - `NEXT_PUBLIC_APP_URL=https://bloomblossom.vercel.app`
   - `ALLOW_DEMO_AUTH=false`

## Webhook Endpoints to Register

- **Razorpay Dashboard → Webhooks:**
  - URL: `https://bloomblossom.vercel.app/api/webhooks/razorpay`
  - Secret: matches `RAZORPAY_WEBHOOK_SECRET`
  - Events: `payment.captured`, `order.paid`, `payment.failed`, `refund.created`, `refund.processed`
- **Shiprocket Dashboard → Settings → API / Webhooks:**
  - URL: `https://bloomblossom.vercel.app/api/webhooks/shiprocket`
  - Header `x-api-key`: matches `SHIPROCKET_WEBHOOK_TOKEN`

## Database Initialization

Run once after provisioning MongoDB Atlas (or trigger via `/admin/dashboard` → Seed button):
```bash
npm run seed
```

## Pre-Launch Verification & Remaining Blockers

- [ ] Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` in Vercel & `.env.local` for sandbox/live payment execution.
- [ ] Set `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_WEBHOOK_TOKEN` and verify pickup location name (`SHIPROCKET_PICKUP_LOCATION`) in Shiprocket.
- [ ] Set distinct `CUSTOMER_SESSION_SECRET` and `NEXT_PUBLIC_APP_URL=https://bloomblossom.vercel.app` in Vercel (note `src/app/layout.tsx` currently defaults fallback `metadataBase` to `https://blossomblooms.vercel.app` when `NEXT_PUBLIC_APP_URL` is unset).
- [ ] Coordinate Developer A storefront integration against `docs/API_CONTRACTS.md` (Razorpay modal trigger on `/checkout`, `/api/cart/quote` preview, `/api/orders/[orderNumber]/tracking`, reviews widget).
- [ ] Verify `/api/health` returns `200` with all external integrations marked `"configured"` before go-live.
