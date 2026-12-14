import 'server-only'
import { Schema } from 'mongoose'

/* --------------------------- Site content --------------------------- */

export const SiteContentSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
)

/* -------------------------- Site settings --------------------------- */

export const SiteSettingsSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    contactPhone: { type: String, default: '7208912982' },
    contactEmail: { type: String, default: 'bloomblossom.customercare@gmail.com' },
    contactAddress: {
      type: String,
      default:
        'Halima Apt, 104, Near Gazi Tower, Kismat Colony, Mumbra Kausa, Thane – 400612',
    },
    showFloatingWhatsApp: { type: Boolean, default: true },
    showBestSellers: { type: Boolean, default: true },
    showTestimonials: { type: Boolean, default: true },
    freeShippingThresholdLocal: { type: Number, default: 999, min: 0 },
    freeShippingThresholdPanIndia: { type: Number, default: 1499, min: 0 },
    localShippingFee: { type: Number, default: 79, min: 0 },
    panIndiaShippingFee: { type: Number, default: 149, min: 0 },
    localPincodePrefixes: { type: [String], default: ['400', '401', '421'] },
    customHamperEnabled: { type: Boolean, default: true },
    couponsEnabled: { type: Boolean, default: true },
    reviewsRequireApproval: { type: Boolean, default: true },
    storeMode: {
      type: String,
      enum: ['NORMAL', 'PAUSE_NEW_ORDERS', 'MAINTENANCE_MODE'],
      default: 'NORMAL',
    },
    maintenanceMessage: {
      type: String,
      default:
        "We're preparing fresh studio updates. Existing orders and scheduled deliveries continue as normal.",
    },
    storeModeReason: { type: String, default: '' },
    storeModeUpdatedBy: { type: String, default: '' },
    storeModeUpdatedAt: { type: Date },
    partialPaymentEnabled: { type: Boolean, default: false },
  },
  { timestamps: true },
)

/* --------------------------- Admin Users ---------------------------- */

export const AdminUserSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayName: { type: String, required: true, trim: true },
    role: { type: String, enum: ['owner', 'admin', 'staff'], default: 'staff', index: true },
    passwordHash: { type: String, required: true },
    active: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 1, min: 1 },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
)

/* ------------------------- Admin Audit Log -------------------------- */

export const AdminAuditLogSchema = new Schema(
  {
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, required: true },
    summary: { type: String, required: true },
    actorRole: { type: String, default: '' },
    actorId: { type: String, default: '' },
    metadata: { type: Schema.Types.Mixed },
    ip: { type: String, default: '' },
  },
  { timestamps: true },
)
AdminAuditLogSchema.index({ createdAt: -1 })
AdminAuditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 180 })

/* --------------------------- Rate Limit ----------------------------- */

export const RateLimitSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    count: { type: Number, required: true, default: 1 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false },
)
RateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

/* -------------------------- Revoked Tokens -------------------------- */

export const RevokedTokenSchema = new Schema(
  {
    jti: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false },
)
RevokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

/* ------------------------- Revoked Subjects ------------------------- */

export const RevokedSubjectSchema = new Schema(
  {
    subject: { type: String, required: true, unique: true },
    revokedBefore: { type: Date, required: true },
    deleted: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false },
)
RevokedSubjectSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
