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
    partialPaymentMinAdvance: { type: Number, default: 1500, min: 0 },
    partialPaymentFee: { type: Number, default: 0, min: 0 },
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

/* --------------------------- OTP Challenge -------------------------- */
// Intentionally stores ONLY challenge metadata (attempts, lockout, request id, timestamps).
// Never stores the OTP value or an OTP hash — verification is delegated to MSG91 (or dev mock).

export const OtpChallengeSchema = new Schema(
  {
    challengeId: { type: String, required: true, index: true },
    phoneHash: { type: String, required: true, unique: true },
    purpose: { type: String, enum: ['login', 'google-link'], default: 'login' },
    pendingLinkId: { type: String, default: '' },
    provider: { type: String, enum: ['msg91'], default: 'msg91' },
    providerReqId: { type: String, default: '' },
    channel: { type: String, enum: ['sms', 'voice'], default: 'sms' },
    attempts: { type: Number, default: 0, min: 0 },
    sendWindowCount: { type: Number, default: 0, min: 0 },
    sendWindowStartedAt: { type: Date, default: Date.now },
    sendDailyCount: { type: Number, default: 0, min: 0 },
    sendDailyResetAt: { type: Date, required: true },
    lockedUntil: { type: Date },
    lastSentAt: { type: Date, required: true },
    consumedAt: { type: Date },
    expiresAt: { type: Date, required: true },
    cleanupAt: { type: Date, required: true },
  },
  { timestamps: true },
)
OtpChallengeSchema.index({ cleanupAt: 1 }, { expireAfterSeconds: 0 })

/* ------------------------- Email OTP Challenge ---------------------- */
// Stores only hashed OTP (HMAC-SHA256) and bcrypt password hash (never plaintext OTP or password).

export const EmailOtpChallengeSchema = new Schema(
  {
    challengeId: { type: String, required: true, index: true },
    challengeKey: { type: String, required: true, unique: true },
    emailHash: { type: String, required: true, index: true },
    purpose: { type: String, enum: ['signup', 'reset'], required: true },
    pendingName: { type: String, default: '', trim: true },
    pendingPasswordHash: { type: String, default: '' },
    otpHash: { type: String, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    sendWindowCount: { type: Number, default: 0, min: 0 },
    sendWindowStartedAt: { type: Date, default: Date.now },
    sendDailyCount: { type: Number, default: 0, min: 0 },
    sendDailyResetAt: { type: Date, required: true },
    lockedUntil: { type: Date },
    lastSentAt: { type: Date, required: true },
    consumedAt: { type: Date },
    expiresAt: { type: Date, required: true },
    cleanupAt: { type: Date, required: true },
  },
  { timestamps: true },
)
EmailOtpChallengeSchema.index({ cleanupAt: 1 }, { expireAfterSeconds: 0 })

/* ------------------------- OAuth Transactions ----------------------- */

export const OAuthTransactionSchema = new Schema(
  {
    txId: { type: String, required: true, unique: true },
    provider: { type: String, enum: ['google'], default: 'google' },
    stateHash: { type: String, required: true },
    nonceHash: { type: String, required: true },
    codeVerifier: { type: String, required: true },
    returnTo: { type: String, default: '/account' },
    consumedAt: { type: Date },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
)
OAuthTransactionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

/* ------------------------- Pending Google Link ---------------------- */

export const PendingGoogleLinkSchema = new Schema(
  {
    pendingId: { type: String, required: true, unique: true },
    jti: { type: String, required: true, unique: true },
    googleSub: { type: String, required: true },
    googleEmail: { type: String, required: true, trim: true },
    consumedAt: { type: Date },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
)
PendingGoogleLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

/* ------------------------- SMS Monthly Quota ------------------------ */

export const SmsMonthlyQuotaSchema = new Schema(
  {
    monthKey: { type: String, required: true, unique: true },
    count: { type: Number, default: 0, min: 0 },
    capSnapshot: { type: Number, default: 5000, min: 1 },
  },
  { timestamps: true },
)

/* ------------------------- Auth Audit Log --------------------------- */

export const AuthAuditLogSchema = new Schema(
  {
    event: {
      type: String,
      enum: [
        'otp_sent',
        'otp_resent',
        'otp_verify_failed',
        'otp_verified',
        'otp_locked',
        'email_otp_sent',
        'email_otp_resent',
        'email_otp_verified',
        'email_otp_verify_failed',
        'email_otp_locked',
        'email_monthly_cap_reached',
        'password_reset_success',
        'rate_limited',
        'turnstile_rejected',
        'sms_monthly_cap_reached',
        'google_auth_rejected',
        'google_linked',
        'google_link_conflict',
        'session_created',
        'session_revoked',
        'blocked_login_attempt',
        'login_success',
        'login_failed',
        'logout',
        'logout_all',
        'profile_completed',
        'abuse_spike',
      ],
      required: true,
      index: true,
    },
    uid: { type: String, default: '', index: true },
    phoneMasked: { type: String, default: '' },
    emailMasked: { type: String, default: '' },
    phoneHash: { type: String, default: '', index: true },
    ip: { type: String, default: '', index: true },
    reason: { type: String, default: '' },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
)
AuthAuditLogSchema.index({ createdAt: -1 })
AuthAuditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 180 })
