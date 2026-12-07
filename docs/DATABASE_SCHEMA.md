# Bloom Blossom — Database Schema Reference (`docs/DATABASE_SCHEMA.md`)

Database: **MongoDB Atlas** via Mongoose ODM (`src/backend/database/models.ts` + `src/backend/database/schemas/*`).

## Collections & Indexes

### 1. `categories` (`CategoryModel`)
- `slug` (`String`, required, unique)
- `label`, `name` (`String`, required)
- `icon`, `imagePublicId`, `blurb`, `seoTitle`, `seoDescription` (`String`)
- `order` (`Number`, default `0`), `active` (`Boolean`, default `true`)
- Indexes: `{ slug: 1 }` (unique), `{ active: 1, order: 1, createdAt: 1 }`

### 2. `products` (`ProductModel`)
- `slug` (`String`, required, unique), `sku` (`String`, sparse unique)
- `name` (`String`, required), `price` (`Number`, required, `min: 0`), `originalPrice` (`Number`, `min: 0`)
- `images` (`String[]`), `imagePublicIds` (`String[]`), `categories` (`String[]`, indexed)
- `inStock` (`Boolean`), `stockQuantity` (`Number`, `min: 0`), `trackInventory` (`Boolean`, default `false`), `lowStockThreshold` (`Number`, default `3`)
- `availability`: `'in-stock' | 'made-to-order'`
- `shippingType`: `'local-fresh' | 'pan-india'`
- `isHamperBase`, `isHamperAddon`, `bestSeller`, `active` (`Boolean`)
- `weightGrams` (`Number`, default `500`), `dimensionsCm` (`{ length, breadth, height }`)
- `ratingAvg`, `ratingCount` (`Number`)
- Indexes: `{ slug: 1 }` (unique), `{ sku: 1 }` (sparse unique), `{ active: 1, createdAt: -1 }`, `{ active: 1, inStock: 1, price: 1 }`, `{ active: 1, bestSeller: 1 }`, text index `{ name, description, categories }`

### 3. `hamperconfigs` (`HamperConfigModel`)
- `slug` (unique), `title`, `description`, `baseProductSlugs[]`, `allowedAddonSlugs[]`, `basePackagingFee`, `discountPercent` (`0..50`), `maxAddons` (`1..15`), `allowPersonalisation`, `active`, `featured`

### 4. `coupons` (`CouponModel`)
- `code` (uppercase, unique), `description`, `discountType` (`'percent' | 'flat'`), `discountValue`, `minOrderAmount`, `maxDiscountAmount`, `usageLimit`, `usedCount`, `perCustomerLimit`, `startsAt`, `expiresAt`, `active`

### 5. `users` (`UserModel`)
- `uid` (unique), `phone` (sparse unique), `name`, `email`, `isBlocked`, `lastLoginAt`
- `addresses[]`: `{ _id, label, recipientName, recipientPhone, address, landmark, city, state, pincode, isDefault }`

### 6. `carts` (`CartModel`) & `wishlists` (`WishlistModel`)
- `CartModel`: `uid` (unique), `items[]` (`slug`, `qty`, `itemType`, `hamperConfigSlug`, `addonSlugs[]`, `personalisation`, `substitutionPreference`), `giftNote`, `substitutionPreference`, `couponCode`
- `WishlistModel`: `uid` (unique), `slugs[]`

### 7. `orders` (`OrderModel`)
- `orderNumber` (unique), `items[]` (historical price/originalPrice/hamper/personalisation snapshot)
- `subtotal`, `discountAmount`, `shippingFee`, `totalAmount`, `couponCode`, `currency` (`INR`)
- `customer`: `{ name, phone, uid, address, landmark, city, state, pincode, notes }`
- `paymentMethod`: `'razorpay' | 'prepaid-whatsapp'`
- `paymentStatus`: `'pending' | 'paid' | 'failed' | 'refunded' | 'partially-refunded'`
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

### 12. `newslettersubscribers`, `contactinquiries`, `sitecontents`, `sitesettings`, `adminauditlogs`, `ratelimits`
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
