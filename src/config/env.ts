import 'server-only'

/**
 * Central feature-flag helpers. The store previews cleanly with seed data
 * and activates live MongoDB, Cloudinary, Firebase, and Razorpay integrations
 * as corresponding environment variables are configured.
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
  Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET)

export const isRazorpayWebhookEnabled = () =>
  Boolean(process.env.RAZORPAY_WEBHOOK_SECRET)

export const isShiprocketEnabled = () =>
  Boolean(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD)
