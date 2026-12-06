import 'server-only'
import { z } from 'zod'
import { ORDER_STATUSES, PAYMENT_STATUSES } from '@/types/order'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5MB
const DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/i

/**
 * Validates that an image reference is a safe relative path, http(s) URL, or
 * a base64-encoded raster image (JPEG, PNG, WebP) within the 5MB limit.
 */
export function isSafeImageSource(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//')
  }
  if (trimmed.startsWith('data:')) {
    const match = DATA_IMAGE_RE.exec(trimmed)
    if (!match) return false
    const base64Body = match[2]
    const estimatedBytes = Math.floor((base64Body.length * 3) / 4)
    return estimatedBytes > 0 && estimatedBytes <= MAX_IMAGE_BYTES
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || (process.env.NODE_ENV !== 'production' && parsed.protocol === 'http:')
  } catch {
    return false
  }
}

/**
 * Defense-in-depth same-origin check for browser-facing JSON POST endpoints.
 */
export function isAllowedOrigin(req: Request): boolean {
  const fetchSite = req.headers.get('sec-fetch-site')
  if (fetchSite === 'cross-site') return false

  const allowedHosts = new Set<string>()
  const hostHeader = req.headers.get('host')?.split(',')[0]?.trim()
  if (hostHeader) allowedHosts.add(hostHeader)
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  if (
    forwardedHost &&
    (!hostHeader ||
      process.env.VERCEL === '1' ||
      process.env.RENDER === 'true' ||
      Boolean(req.headers.get('cf-ray')))
  ) {
    allowedHosts.add(forwardedHost)
  }
  for (const rawUrl of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.CF_PAGES_URL,
  ]) {
    const trimmedUrl = rawUrl?.trim()
    if (!trimmedUrl) continue
    try {
      allowedHosts.add(new URL(trimmedUrl).host)
    } catch {
      // ignore invalid URL
    }
  }

  const origin = req.headers.get('origin')
  if (origin) {
    try {
      return allowedHosts.has(new URL(origin).host)
    } catch {
      return false
    }
  }

  const referer = req.headers.get('referer')
  if (referer) {
    try {
      return allowedHosts.has(new URL(referer).host)
    } catch {
      return false
    }
  }

  return true
}

export const authVerifySchema = z.object({
  idToken: z.string().trim().min(10).max(4096),
})

export const checkoutItemInputSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  qty: z.coerce.number().int().min(1).max(50),
})

export const checkoutCustomerInputSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required').max(100),
  address: z.string().trim().min(5, 'Full delivery address is required').max(400),
  city: z.string().trim().min(2, 'City is required').max(80),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
  notes: z.string().trim().max(500).optional().default(''),
})

export const checkoutPayloadSchema = z.object({
  items: z.array(checkoutItemInputSchema).min(1).max(50),
  customer: checkoutCustomerInputSchema,
})

export const orderStatusSchema = z.enum(ORDER_STATUSES as [string, ...string[]])
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES as [string, ...string[]])

export const customerProfileUpdateSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  addresses: z
    .array(
      z.object({
        label: z.string().trim().max(40).optional().default('Delivery Address'),
        address: z.string().trim().min(5, 'Address too short').max(400),
        city: z.string().trim().min(2, 'City is required').max(80),
        pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
      }),
    )
    .max(5),
})

export const orderFulfillmentSchema = z.object({
  paymentStatus: paymentStatusSchema.optional(),
  courierName: z.string().trim().max(80).optional().default(''),
  awbCode: z.string().trim().max(80).optional().default(''),
  trackingUrl: z
    .string()
    .trim()
    .max(400)
    .refine((v) => !v || /^https?:\/\//i.test(v), 'Tracking URL must start with http:// or https://')
    .optional()
    .default(''),
  substitutionNote: z.string().trim().max(300).optional().default(''),
})

export const customerReviewInputSchema = z.object({
  productSlug: z.string().trim().min(1).max(120),
  customerName: z.string().trim().min(2, 'Please enter your name').max(80),
  rating: z.coerce.number().int().min(1, 'Rating must be 1–5').max(5, 'Rating must be 1–5'),
  title: z.string().trim().max(120).optional().default(''),
  comment: z
    .string()
    .trim()
    .min(8, 'Please write at least 8 characters about your experience')
    .max(1000),
  imageUrl: z
    .string()
    .trim()
    .max(2048)
    .refine((v) => !v || isSafeImageSource(v), 'Review photo must be a valid image URL or under 5MB.')
    .optional()
    .default(''),
})

export const reviewModerationSchema = z.enum(['pending', 'approved', 'rejected'])
