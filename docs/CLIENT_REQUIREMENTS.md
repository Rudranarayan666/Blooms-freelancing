# Bloom Blossom — Client Materials & Access Checklist

This checklist tracks all branding, product data, shipping parameters, legal approvals, and third-party collaborator access required from **Bloom Blossom** prior to final production release.

> **Security Rule:** Never collect or send third-party account passwords over plain chat. Use official collaborator/IAM invites (Render Team, MongoDB Atlas Project User, Cloudflare Member, GitHub Collaborator) or encrypted credential handoff.

---

## 1. Branding & Studio Identity
- [x] Logo assets (`public/logo/bloom-blossom-logo.png`) — *Existing in repo*
- [x] Brand palette & typography tokens — *Configured in `globals.css` & `DESIGN.md`*
- [x] Studio address & social links — *Thane studio address, Instagram & YouTube links configured*
- [ ] Updated high-resolution studio & homepage lifestyle photography (if client wants to replace starter images)

## 2. Product Information & Catalog
- [x] Starter 14 categories & hero catalog SKU mix (`src/server/seed/catalog-data.ts`)
- [ ] Final client sign-off on product names, selling prices, MRP comparison prices, stock counts, and descriptions
- [ ] Variant/size confirmations (if any product requires multi-size pricing overrides)

## 3. Custom & Curated Hampers
- [x] Custom Hamper Builder product selection, live totals, gift message & substitution options
- [ ] Final client confirmation on curated hamper descriptions, ribbon/box options, and seasonal substitution rules

## 4. Shipping & Agreed Shiprocket Workflow
- [x] Manual fulfillment UI + Shiprocket API order/tracking code implemented (`src/server/integrations/shiprocket.ts`)
- [ ] Serviceable pan-India PIN code policy (vs Mumbai/Thane fresh flower local delivery radius)
- [ ] Default parcel dimensions (`length`, `breadth`, `height`, `weight`) per bouquet/hamper category
- [ ] Client Shiprocket API user credentials (`SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_LOCATION`)

## 5. Business & Legal Content Approval
- [x] Privacy Policy, Terms & Conditions, Cookie Policy, Refund, Shipping & Substitution drafts (`src/config/policies.ts`)
- [ ] Client legal review & written approval of published policy text, GST/business name, and FAQ answers

## 6. Third-Party Service Access & Production Keys
- [ ] **Cloudflare:** DNS zone access for client's already-purchased domain + optional Web Analytics token (`NEXT_PUBLIC_CLOUDFLARE_BEACON_TOKEN`)
- [ ] **Render:** Production Web Service access (`MONGODB_URI`, `SESSION_SECRET`, `ADMIN_PASSWORD_HASH`, provider secrets)
- [ ] **MongoDB Atlas:** Production database connection string (`MONGODB_URI`) & IP allowlist configured for Render
- [ ] **Cloudinary:** Cloud name, API key, and API secret (`CLOUDINARY_*`)
- [ ] **Firebase:** Authorized production domain added in Firebase Auth Console + Service Account keys (`FIREBASE_*`)
- [ ] **Razorpay:** Merchant KYC approved + Live API keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) pointing to `/api/webhooks/razorpay`
- [ ] **GitHub:** Repository collaborator access for client handover upon milestone clearance
