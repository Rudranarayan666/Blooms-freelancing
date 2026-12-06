# Bloom Blossom — Feature Completion Matrix

> **Status Taxonomy (Mandatory):**
> `Existing and verified` · `Already implemented but needs testing` · `Incomplete` · `Not implemented` · `Requires client input` · `Requires third-party account/API access` · `Optional / separately chargeable` · `Blocked`

---

## Developer A — Storefront, Frontend & Customer Experience

| Feature | Route / Component | Current Status | Notes |
|---|---|---|---|
| Homepage, Branded Header, Marquee & Nav Drawer | `src/app/page.tsx`, `src/components/layout/header.tsx` | Existing and verified | Preserves Bloom Blossom identity & Thane studio copy |
| Category & Product Listing Pages | `src/app/shop/page.tsx`, `src/app/shop/[category]/page.tsx` | Existing and verified | Filters, sorting, empty-search suggestions |
| Product Detail Gallery, Zoom & Variations/Care | `src/app/product/[slug]/page.tsx`, `product-gallery.tsx` | Existing and verified | Gallery zoom, `% OFF`, savings, care & substitution details |
| Quick View, Quick Add, Wishlist & Recently Viewed | `quick-view-modal.tsx`, `wishlist-drawer.tsx`, `recently-viewed.tsx` | Existing and verified | Persistent `localStorage` state |
| Guided Gift Finder (Occasion, Recipient, Budget) | `src/app/gift-finder/page.tsx`, `gift-finder-client.tsx` | Existing and verified | Queries live/in-stock catalog items |
| Interactive Custom Hamper Builder & Gift Card Preview | `src/app/build-hamper/page.tsx`, `hamper-builder-client.tsx` | Existing and verified | Live total + substitution choice (`confirm-whatsapp` / `artist-choice`) |
| Responsive Slide-Over Cart & Prepaid Checkout UI | `cart-drawer.tsx`, `checkout-client.tsx` | Existing and verified | Zero COD option; delivery threshold progress |
| Customer Account, Reorder & Saved Addresses UI | `src/app/account/page.tsx`, `account-client.tsx` | Existing and verified | Supports OTP login, saved addresses, reorder & data deletion |
| Order Tracking Timeline & Live Refresh UI | `account-client.tsx` -> `Track Order` | Already implemented but needs testing | Requires live Shiprocket credentials & sample AWB to test end-to-end |
| Customer Product Review Submission & Display | `product-reviews.tsx`, `/product/[slug]` | Already implemented but needs testing | Verified against live build; awaits MongoDB Atlas live test & moderation |
| Legal Policies & Consent-Gated Cookie Banner | `/policies/[slug]`, `cookie-consent.tsx` | Existing and verified | Zero analytics loaded prior to `Accept All` |
| Accessibility (Checkboxes, Contrast, Skip Link, Keyboard) | `checkbox.tsx`, `globals.css`, `header.tsx` | Existing and verified | Verified via build, HTML probe & JSX structure |

---

## Developer B — Backend, Admin & Business Operations

| Feature | Endpoint / Service | Current Status | Notes |
|---|---|---|---|
| MongoDB Atlas Models & Catalog Caching | `src/server/database/models.ts`, `catalog-service.ts` | Existing and verified | Connected cleanly via `MONGODB_URI` |
| Server-Authoritative Pricing & Atomic Stock Reserve | `src/server/services/checkout-service.ts` | Existing and verified | Never trusts client-submitted prices or totals |
| Firebase Phone OTP & HttpOnly Cookie Sessions | `/api/auth/verify`, `/api/auth/logout`, `customer-auth.ts` | Already implemented but needs testing | Requires live Firebase production domain whitelisting |
| Self-Service Account & Data Deletion | `POST/DELETE /api/account/delete` | Already implemented but needs testing | Verified `401` unauth & `403` cross-site; awaits live Atlas E2E |
| Razorpay Prepaid Order, Verify & Webhook | `/api/payments/razorpay/*`, `/api/webhooks/razorpay` | Already implemented but needs testing | Signature/webhook HMAC unit tested; requires Razorpay test/live keys |
| Agreed Shiprocket Dispatch & Tracking Integration | `src/server/integrations/shiprocket.ts`, `/api/orders/[orderNumber]/track` | Requires third-party account/API access | Manual dispatch push & tracking sync ready; requires `SHIPROCKET_EMAIL`/`PASSWORD` (NO auto-dispatch) |
| Customer Review API & Admin Moderation | `/api/reviews`, `/admin/dashboard/reviews`, `review-service.ts` | Already implemented but needs testing | Pending moderation workflow built; requires MongoDB Atlas live test |
| Full-Control Admin Dashboard (Products, Categories, Orders, Content, Settings, Reviews) | `/admin/dashboard/*`, `admin-service.ts` | Existing and verified | Protected via `bcrypt` + HMAC session + Cloudinary uploads |
| Render + Cloudflare Production Deployment | `/api/health`, `DEPLOYMENT.md` | Requires third-party account/API access | Unified Next.js SSR/API on Render behind Cloudflare DNS/Proxy |

---

## Excluded / Optional / Separately Chargeable Features

| Feature | Classification |
|---|---|
| Automated delivery-person assignment, route optimization, driver dispatch, slot auto-assignment | Not implemented (Explicitly prohibited by Client Brief) |
| Cash on Delivery (COD) | Not implemented (Prepaid only) |
| Native Android / iOS Apps | Optional / separately chargeable |
| AI Chatbot / AI Recommendations | Optional / separately chargeable |
| Loyalty Points, Referral or Affiliate System | Optional / separately chargeable |
| Automated WhatsApp Business API Campaigns | Optional / separately chargeable |
| Advanced CRM / ERP / Warehouse Management | Optional / separately chargeable |
| Multiple Payment Gateways / Subscriptions | Optional / separately chargeable |
