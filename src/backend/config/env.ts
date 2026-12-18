
/**
 * Central feature-flag helpers. The whole app is designed to run with seed data
 * so it previews perfectly, and transparently switches to the live services as
 * soon as the matching environment variables are present.
 */

export const isDbEnabled = () => Boolean(process.env.MONGODB_URI)

export const isCloudinaryEnabled = () =>
  Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET,
  )

export const isMsg91Enabled = () =>
  Boolean(
    process.env.MSG91_AUTH_KEY?.trim() &&
      process.env.MSG91_TEMPLATE_ID?.trim() &&
      process.env.MSG91_SENDER_ID?.trim(),
  )

export const isResendEnabled = () => Boolean(process.env.RESEND_API_KEY?.trim())

export const getResendMonthlyEmailCap = (): number => {
  const raw = Number(process.env.RESEND_MONTHLY_EMAIL_CAP)
  if (Number.isInteger(raw) && raw > 0) return raw
  return 2800
}

export const getResendConfig = () => {
  const expiryRaw = Number(process.env.EMAIL_OTP_EXPIRY_MINUTES)
  const expiryMinutes =
    Number.isFinite(expiryRaw) && expiryRaw >= 1 && expiryRaw <= 15 ? Math.floor(expiryRaw) : 5
  return {
    apiKey: process.env.RESEND_API_KEY?.trim() || '',
    fromEmail:
      process.env.RESEND_FROM_EMAIL?.trim() || 'Bloom Blossom <no-reply@bloomblossom.in>',
    expiryMinutes,
    monthlyCap: getResendMonthlyEmailCap(),
  }
}

export const isMsg91VoiceFallbackEnabled = () =>
  process.env.MSG91_VOICE_FALLBACK_ENABLED?.trim().toLowerCase() === 'true'

export const getMsg91MonthlyOtpCap = (): number => {
  const raw = Number(process.env.MSG91_MONTHLY_OTP_CAP)
  if (Number.isInteger(raw) && raw > 0) return raw
  return 5000
}

export const getMsg91Config = () => {
  const expiryRaw = Number(process.env.MSG91_OTP_EXPIRY_MINUTES)
  const expiryMinutes =
    Number.isFinite(expiryRaw) && expiryRaw >= 1 && expiryRaw <= 15 ? Math.floor(expiryRaw) : 5
  return {
    authKey: process.env.MSG91_AUTH_KEY?.trim() || '',
    templateId: process.env.MSG91_TEMPLATE_ID?.trim() || '',
    senderId: process.env.MSG91_SENDER_ID?.trim() || 'BLMBLS',
    expiryMinutes,
    monthlyCap: getMsg91MonthlyOtpCap(),
    voiceFallbackEnabled: isMsg91VoiceFallbackEnabled(),
  }
}

export const isGoogleOAuthEnabled = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim())

export const getGoogleOAuthConfig = () => {
  const baseUrl = getAppUrl().replace(/\/+$/, '')
  return {
    clientId: process.env.GOOGLE_CLIENT_ID?.trim() || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || '',
    redirectUri:
      process.env.GOOGLE_REDIRECT_URI?.trim() || `${baseUrl}/api/auth/google/callback`,
  }
}

export const getPhoneHmacConfig = () => {
  const verRaw = Number(process.env.PHONE_HMAC_KEY_VERSION)
  const currentVersion = Number.isInteger(verRaw) && verRaw >= 1 ? verRaw : 1
  const legacyRaw = process.env.PHONE_HMAC_LEGACY_SECRETS?.trim() || ''
  const legacySecrets = legacyRaw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length >= 16)
  return {
    secret: process.env.PHONE_HMAC_SECRET?.trim() || '',
    currentVersion,
    legacySecrets,
  }
}

/**
 * Fails fast in production when mandatory customer auth / OTP / CAPTCHA / SMS cap /
 * phone HMAC / session signing secrets are absent. Also rejects ALLOW_DEMO_AUTH in production.
 */
export function assertProductionAuthEnv(): void {
  if (process.env.NODE_ENV !== 'production') return
  if (process.env.ALLOW_DEMO_AUTH === 'true') {
    throw new Error('ALLOW_DEMO_AUTH must never be enabled in production.')
  }
  const missing: string[] = []
  if (!process.env.MSG91_AUTH_KEY?.trim()) missing.push('MSG91_AUTH_KEY')
  if (!process.env.MSG91_TEMPLATE_ID?.trim()) missing.push('MSG91_TEMPLATE_ID')
  if (!process.env.MSG91_SENDER_ID?.trim()) missing.push('MSG91_SENDER_ID')
  const monthlyCap = Number(process.env.MSG91_MONTHLY_OTP_CAP)
  if (!Number.isInteger(monthlyCap) || monthlyCap < 1) {
    missing.push('MSG91_MONTHLY_OTP_CAP (positive integer)')
  }
  const phoneHmacSecret = process.env.PHONE_HMAC_SECRET?.trim() || ''
  if (phoneHmacSecret.length < 16) {
    missing.push('PHONE_HMAC_SECRET (>=16 chars)')
  }
  const sessionSecret = process.env.SESSION_SECRET?.trim() || ''
  if (sessionSecret.length < 16) missing.push('SESSION_SECRET (>=16 chars)')
  const hmacSecret = process.env.CUSTOMER_SESSION_SECRET?.trim() || sessionSecret
  if (hmacSecret.length < 16) missing.push('CUSTOMER_SESSION_SECRET/SESSION_SECRET (>=16 chars)')
  if (!process.env.TURNSTILE_SECRET_KEY?.trim()) missing.push('TURNSTILE_SECRET_KEY')
  const adminHash = process.env.ADMIN_PASSWORD_HASH?.trim() || ''
  if (!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(adminHash)) {
    missing.push('ADMIN_PASSWORD_HASH (valid bcrypt hash)')
  }
  if ((process.env.CRON_SECRET?.trim() || '').length < 16) {
    missing.push('CRON_SECRET (>=16 chars)')
  }
  if (!process.env.RAZORPAY_KEY_ID?.trim()) missing.push('RAZORPAY_KEY_ID')
  if (!process.env.RAZORPAY_KEY_SECRET?.trim()) missing.push('RAZORPAY_KEY_SECRET')
  if (!process.env.RAZORPAY_WEBHOOK_SECRET?.trim()) missing.push('RAZORPAY_WEBHOOK_SECRET')

  if (missing.length > 0) {
    throw new Error(`Missing required production auth environment variables: ${missing.join(', ')}`)
  }
}

export const isRazorpayEnabled = () =>
  Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim())

export const isRazorpayWebhookEnabled = () =>
  Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim())

export const isShiprocketEnabled = () =>
  Boolean(process.env.SHIPROCKET_EMAIL?.trim() && process.env.SHIPROCKET_PASSWORD?.trim())

export const isShiprocketWebhookEnabled = () =>
  Boolean(process.env.SHIPROCKET_WEBHOOK_TOKEN?.trim())

export const isProduction = () => process.env.NODE_ENV === 'production'

const DEFAULT_PREPAID_ORDER_EXPIRY_HOURS = 24
const MIN_PREPAID_ORDER_EXPIRY_HOURS = 1
const MAX_PREPAID_ORDER_EXPIRY_HOURS = 168

/**
 * How long an unpaid prepaid (WhatsApp) order keeps its stock reservation.
 * Configurable with PREPAID_ORDER_EXPIRY_HOURS (1 to 168 hours, default 24).
 */
export function getPrepaidOrderExpiryMs(): number {
  const raw = Number(process.env.PREPAID_ORDER_EXPIRY_HOURS)
  const hours = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_PREPAID_ORDER_EXPIRY_HOURS
  const clamped = Math.min(
    MAX_PREPAID_ORDER_EXPIRY_HOURS,
    Math.max(MIN_PREPAID_ORDER_EXPIRY_HOURS, Math.floor(hours)),
  )
  return clamped * 60 * 60 * 1000
}

export const getAppUrl = () =>
  process.env.NEXT_PUBLIC_APP_URL?.trim() ||
  process.env.RENDER_EXTERNAL_URL?.trim() ||
  process.env.CF_PAGES_URL?.trim() ||
  'https://bloomblossom.in'
