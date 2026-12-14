# Bloom Blossom — Database Schema Reference (`docs/DATABASE_SCHEMA.md`)

Database: **MongoDB Atlas** via Mongoose ODM (`src/backend/database/models.ts` + `src/backend/database/schemas/*`).

## Collections & Indexes

### 1. `categories` (`CategoryModel`)
- `slug` (`String`, required, unique)
- `label`, `name` (`String`, required)
- `icon`, `imagePublicId`, `blurb`, `parentSlug`, `seoTitle`, `seoDescription` (`String`)
- `featured` (`Boolean`, default `false`), `showOnHomepage` (`Boolean`, default `true`)
- `order` (`Number`, default `0`), `active` (`Boolean`, default `true`)
- Indexes: `{ slug: 1 }` (unique), `{ active: 1, order: 1, createdAt: 1 }`

### 2. `products` (`ProductModel`)
- `slug` (`String`, required, unique), `sku` (`String`, sparse unique)
- `name` (`String`, required), `costPrice` (`Number`, private — excluded via `-costPrice` from all public queries and `staff` admin views), `price` (`Number`, required, `min: 0`), `originalPrice` (`Number`, `min: 0`), `discountAmount` (`Number`), `discountPercent` (`Number`)
- `images` (`String[]`), `imagePublicIds` (`String[]`), `categories` (`String[]`, indexed), `subcategories` (`String[]`), `tags` (`String[]`), `displayOrder` (`Number`, default `0`), `status` (`'published' | 'draft' | 'archived'`, default `'published'`)
- `variants[]`: `{ id, name, sku, colour, price, originalPrice, inStock, stockQuantity }`
- `partialPaymentEnabled` (`Boolean`, default `false`), `minAdvancePercent` (`Number`, `10..100`, default `50`) — used only when CR #1 feature flag is enabled
- `inStock` (`Boolean`), `stockQuantity` (`Number`, `min: 0`), `trackInventory` (`Boolean`, default `false`), `lowStockThreshold` (`Number`, default `3`)
- `availability`: `'in-stock' | 'made-to-order'`
- `shippingType`: `'local-fresh' | 'pan-india'`
- `isHamperBase`, `isHamperAddon`, `bestSeller`, `active` (`Boolean`)
- `weightGrams` (`Number`, default `500`), `dimensionsCm` (`{ length, breadth, height }`)
- `ratingAvg`, `ratingCount` (`Number`), `createdAt`, `updatedAt` (`Date`, timestamps)
- Runtime Storefront Derivations (non-persisted): `recentSalesCount` & `isFastSelling` (computed from last 14 days of confirmed/paid orders; `salesCount >= 3` or `'trending'` tag sets `isFastSelling: true`)
- Indexes: `{ slug: 1 }` (unique), `{ sku: 1 }` (sparse unique), `{ active: 1, createdAt: -1 }`, `{ active: 1, inStock: 1, price: 1 }`, `{ active: 1, bestSeller: 1 }`, text index `{ name, description, categories }`

### 3. `hamperconfigs` (`HamperConfigModel`)
- `slug` (unique), `title`, `description`, `baseProductSlugs[]`, `allowedAddonSlugs[]`, `basePackagingFee`, `discountPercent` (`0..50`), `maxAddons` (`1..15`), `allowPersonalisation`, `active`, `featured`

### 4. `coupons` (`CouponModel`)
- `code` (uppercase, unique), `description`, `discountType` (`'percent' | 'flat'`), `discountValue`, `minOrderAmount`, `maxDiscountAmount`, `usageLimit`, `usedCount`, `perCustomerLimit`, `startsAt`, `expiresAt`, `active`

### 5. `users` (`UserModel`)
- `uid` (unique), `phone` (sparse unique), `name`, `firstName`, `lastName`, `email`, `isBlocked`, `tokenVersion`, `lastLoginAt`
- `addresses[]`: `{ _id, label, recipientName, recipientPhone, address, addressLine2, landmark, city, state, pincode, deliveryInstructions, isDefault }`
- `browsingHistory[]`: `{ slug, category, viewedAt }` (capped at 16 most recent items / 30d window for logged-in personalisation)

### 6. `carts` (`CartModel`) & `wishlists` (`WishlistModel`)
- `CartModel`: `uid` (unique), `items[]` (`slug`, `qty`, `itemType`, `hamperConfigSlug`, `addonSlugs[]`, `personalisation`, `substitutionPreference`), `giftNote`, `substitutionPreference`, `couponCode`
- `WishlistModel`: `uid` (unique), `slugs[]`

### 7. `orders` (`OrderModel`)
- `orderNumber` (unique), `items[]` (historical `price`, `originalPrice`, `partialPaymentAllowed`, `minAdvancePercent`, hamper & personalisation snapshots)
- `subtotal`, `discountAmount`, `shippingFee`, `totalAmount`, `couponCode`, `currency` (`INR`)
- `customer`: `{ name, phone, uid, address, addressLine2, landmark, city, state, pincode, deliveryInstructions, notes }`
- `paymentMethod`: `'razorpay' | 'prepaid-whatsapp'`
- `paymentStatus`: `'pending' | 'paid' | 'failed' | 'refunded' | 'partially-refunded'`
- **CR #1 Payment Ledger Fields (used when `SiteSettings.partialPaymentEnabled === true`):**
  - `partialPaymentUsed` (`Boolean`), `onlinePayableAmount` (`Number`), `remainingBalance` (`Number`), `paidOnlineAmount` (`Number`), `collectedOfflineAmount` (`Number`), `paymentLedgerStatus` (`'UNPAID' | 'PARTIALLY_PAID' | 'PAID'`), `collectionEntries[]` (`{ id, source, method, amount, referenceNumber, note, collectedBy, collectedAt }`)
- `razorpayOrderId`, `razorpayPaymentId`, `paidAt`, `idempotencyKey`, `inventoryReserved`, `expiresAt`
- `shippingZone`: `'local-mumbai-thane' | 'pan-india'`
- `dispatchApproved`, `dispatchApprovedAt`, `shipmentStatus`, `awbCode`, `courierName`, `trackingUrl`
- `substitutionPreference`, `substitutionRecord`
- `status`: `'pending' | 'confirmed' | 'preparing' | 'ready-for-dispatch' | 'out-for-delivery' | 'delivered' | 'cancelled' | 'refunded' | 'sent-via-whatsapp'`
- `statusHistory[]`: `{ status, note, updatedBy, updatedAt }`
- Indexes: unique partial index `{ 'customer.uid': 1, idempotencyKey: 1 }`, `{ createdAt: -1 }`, `{ 'customer.uid': 1, createdAt: -1 }`, `{ 'customer.phone': 1, createdAt: -1 }`, `{ couponCode: 1, 'customer.uid': 1 }`

### 8. `payments` (`PaymentModel`)
- `orderNumber`, `uid`, `provider: 'razorpay'`, `razorpayOrderId` (unique), `razorpayPaymentId` (sparse unique), `amount`, `amountPaise`, `currency`, `method`, `status` (`created | authorized | captured | failed | refunded | partially-refunded`), `refundedAmount`, `refundIds[]`, `failureCode`, `failureReason`, `rawPayload`

### 9. `webhookevents` (`WebhookEventModel`)
- Unique composite index `{ provider: 1, eventId: 1 }` (`'razorpay' | 'shiprocket'`), `eventType`, `signatureValid`, `status` (`processed | ignored | failed`), `error`, `processedAt`, `payload`

### 10. `shipments` (`ShipmentModel`)
- `orderNumber` (unique), `provider: 'shiprocket'`, `shiprocketOrderId`, `shipmentId`, `awbCode`, `courierCompanyId`, `courierName`, `labelUrl`, `manifestUrl`, `trackingUrl`, `status`, `pickupLocation`, `weightGrams`, `dimensionsCm`, `approvedByAdminAt`, `lastSyncedAt`, `lastError`, `trackingEvents[]`

### 11. `reviews` (`ReviewModel`)
- Unique composite `{ uid: 1, productSlug: 1 }`, `customerName`, `rating` (`1..5`), `title`, `comment`, `images[]`, `verifiedPurchase`, `status` (`pending | approved | rejected`), `adminNote`

### 12. `adminusers` (`AdminUserModel`)
- `username` (lowercase unique), `displayName`, `role` (`'owner' | 'admin' | 'staff'`), `passwordHash` (bcrypt), `active`, `lastLoginAt`, `createdBy`

### 13. `sitesettings` (`SiteSettingsModel`), `adminauditlogs`, `newslettersubscribers`, `contactinquiries`, `sitecontents`, `ratelimits`
- `SiteSettingsModel` includes `storeMode` (`'NORMAL' | 'PAUSE_NEW_ORDERS' | 'MAINTENANCE_MODE'`), `maintenanceMessage`, `storeModeReason`, `storeModeUpdatedBy`, `storeModeUpdatedAt`, and `partialPaymentEnabled` (default `false`).
- `AdminAuditLogModel` records `action`, `entityType`, `entityId`, `summary`, `actorRole`, `actorId`, `ip`, with 180d TTL.
- `RateLimitModel` includes TTL index `{ expiresAt: 1 }, { expireAfterSeconds: 0 }` for automatic distributed rate-limit cleanup across serverless invocations.

## State Machines

- **Order Status (`canTransitionOrderStatus`):**
  - `pending` → `confirmed` | `preparing` | `cancelled` | `sent-via-whatsapp`
  - `confirmed` → `preparing` | `ready-for-dispatch` | `cancelled` | `refunded`
  - `preparing` → `ready-for-dispatch` | `out-for-delivery` | `cancelled` | `refunded`
  - `ready-for-dispatch` → `out-for-delivery` | `cancelled` | `refunded`
  - `out-for-delivery` → `delivered` | `cancelled` | `refunded`
  - `delivered` → `refunded`
  - `cancelled` → `refunded`
  - `refunded` → terminal
