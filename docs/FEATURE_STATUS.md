# Bloom Blossom — Feature Status Matrix

**Baseline Branch:** `main` (`caa66f2`)

| Area | Feature | Current Status | Notes / Code Reference |
|---|---|---|---|
| **Catalog & Assets** | Core `Product` & `Category` models | **Implemented** | `src/backend/database/schemas/catalog.ts`, `35` products / `9` categories imported |
| | `Website-20261213T085647Z-1-001` optimization & import | **Implemented** | `117` source images processed (`93.17%` byte reduction), `115` uploaded to Cloudinary |
| | `client-reference/bloom-blossom-drive/` import | **Awaiting Client Folder** | Directory not present on disk yet; `.gitignore` protected |
| | Internal `costPrice`, `variants`, `subcategories`, `tags`, `displayOrder`, `status` | **Missing -> Implementing** | Additive extension in `catalog.ts`, stripped from public APIs |
| | Category `parentSlug`, `featured`, `showOnHomepage` | **Missing -> Implementing** | Additive extension in `catalog.ts` + Admin `CategoryForm` |
| **Payments** | Prepaid Razorpay orders + capture + HMAC verify + webhooks | **Implemented** | `src/backend/payment/razorpay.ts`, `payment-service.ts`, `/api/webhooks/razorpay` |
| | No normal COD enforcement | **Implemented** | Enforced in `checkoutPayloadSchema` and `payment-service.ts` |
| | Partial-Payment CR (feature-flagged OFF by default) | **Missing -> Implementing** | Tracked separately from INR 43k scope (`partialPaymentEnabled: false`) |
| **Shipping** | Shiprocket manual dispatch + AWB + tracking + webhooks | **Implemented** | `src/backend/shipping/shiprocket.ts`, `shipment-service.ts` |
| | Delivery charges policy (no dynamic courier price swap) | **Implemented** | Fixed Mumbai/Thane vs Pan-India zone rules in `pricing-service.ts` |
| **Hampers** | Custom Hamper builder + stock/addon/bundle calculation | **Implemented** | `/build-hamper`, `src/backend/catalog/hamper-service.ts` |
| | Curated/substitution notes & approval workflow | **Implemented** | `substitutionPreference` + `/api/orders/[orderNumber]/substitution` |
| **Auth & Customer** | Firebase Phone OTP + Firebase Admin verify + `HttpOnly` JWT | **Implemented** | `src/backend/auth/customer-auth.ts`, `/api/auth/verify` |
| | OTP provider abstraction + `60s` resend cooldown | **Partial -> Implementing** | Currently `30s` client timer in `auth-modal.tsx`; extracting `otp-provider.ts` |
| | First-time onboarding (`firstName` req, `lastName`/`email` opt, no forced addr) | **Partial -> Implementing** | Account currently uses single `name`; adding explicit onboarding flow |
| | Extended saved addresses (`addressLine2`, `deliveryInstructions`) | **Missing -> Implementing** | `AddressSchema`, account, checkout |
| | Privacy-conscious homepage personalisation | **Partial -> Implementing** | Guest `RecentlyViewed` only -> adding capped history & contextual shelves |
| **Admin & Security** | Operations Overview, Products, Categories, Orders, Reviews, Coupons, Analytics | **Implemented** | `/admin/dashboard/*` |
| | Admin RBAC (`owner` / `admin` / `staff`) + Admin User management | **Missing -> Implementing** | Upgrading `admin-auth.ts`, `operations.ts`, audit logs |
| | Website Availability Modes (`NORMAL` / `PAUSE_NEW_ORDERS` / `MAINTENANCE_MODE`) | **Missing -> Implementing** | Backend checkout/payment gate + SSR/client maintenance screen |
| **Architecture** | Unified Next.js 16 SSR on Render behind Cloudflare | **Ready** | Verified via `next build` & `next start` |
| | Cross-origin CORS (`ALLOWED_ORIGINS`) & `NEXT_PUBLIC_API_BASE_URL` prep | **Missing -> Implementing** | Additive prep for Cloudflare Pages split option |
