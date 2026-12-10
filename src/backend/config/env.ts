import 'server-only'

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

export const isFirebaseClientEnabled = () =>
  Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  )

export const isFirebaseAdminEnabled = () =>
  Boolean(
    process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY,
  )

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
