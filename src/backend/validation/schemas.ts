import { z } from 'zod'
import { ORDER_STATUSES } from '@/shared/types/order'
import { isAllowedReviewCloudinaryUrl, validateDataUrlImage } from '@/backend/media/cloudinary'
export { isAllowedOrigin } from '@/backend/security/request-guards'

const SLUG_REGEX = /^[a-z0-9-]{1,120}$/
const ORDER_NUMBER_REGEX = /^[A-Za-z0-9_-]{4,40}$/
const COUPON_CODE_REGEX = /^[A-Za-z0-9_-]{0,32}$/

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5MB

/**
 * Validates that an image reference is a safe relative path, http(s) URL, or
 * a base64-encoded raster image (JPEG, PNG, WebP) with valid magic bytes within 5MB.
 */
export function isSafeImageSource(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.startsWith('/\\')
  }
  if (trimmed.startsWith('data:')) {
    try {
      validateDataUrlImage(trimmed)
      return true
    } catch {
      return false
    }
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || (process.env.NODE_ENV !== 'production' && parsed.protocol === 'http:')
  } catch {
    return false
  }
}

export function isSafeExternalHttpsUrl(value: string | null | undefined): boolean {
  if (!value) return false
  try {
    const parsed = new URL(value.trim())
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export const otpSendSchema = z.object({
  phone: z.string().trim().min(10, 'Enter a valid 10-digit Indian mobile number').max(16),
  turnstileToken: z.string().trim().max(2048).optional(),
  consentAccepted: z.boolean().optional(),
})

export const otpResendSchema = z.object({
  phone: z.string().trim().min(10, 'Enter a valid 10-digit Indian mobile number').max(16),
  channel: z.enum(['sms', 'voice']).optional().default('sms'),
  turnstileToken: z.string().trim().max(2048).optional(),
})

export const otpVerifySchema = z.object({
  phone: z.string().trim().min(10, 'Enter a valid 10-digit Indian mobile number').max(16),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter a valid 6-digit OTP'),
})

const emailPasswordField = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .refine((val) => /[A-Za-z]/.test(val) && /\d/.test(val), {
    message: 'Password must include at least one letter and one number',
  })

export const emailSignupSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(100),
  email: z.string().trim().email('Enter a valid email address').max(160).toLowerCase(),
  password: emailPasswordField,
  turnstileToken: z.string().trim().max(2048).optional(),
  consentAccepted: z.boolean().optional(),
})

export const emailVerifySignupSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160).toLowerCase(),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter a valid 6-digit OTP'),
})

export const emailLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160).toLowerCase(),
  password: z.string().min(1, 'Enter your password').max(128),
  turnstileToken: z.string().trim().max(2048).optional(),
})

export const emailResendSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160).toLowerCase(),
  purpose: z.enum(['signup', 'reset']),
  turnstileToken: z.string().trim().max(2048).optional(),
})

export const emailForgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160).toLowerCase(),
  turnstileToken: z.string().trim().max(2048).optional(),
})

export const emailResetPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160).toLowerCase(),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter a valid 6-digit OTP'),
  newPassword: emailPasswordField,
})

export const completeProfileSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  lastName: z.string().trim().max(60).optional().default(''),
  email: z
    .string()
    .trim()
    .email('Enter a valid email address')
    .max(160)
    .optional()
    .or(z.literal('')),
  address: z
    .object({
      label: z.string().trim().min(1).max(40).optional().default('Home'),
      address: z.string().trim().min(5, 'Full delivery address is required').max(400),
      addressLine2: z.string().trim().max(200).optional().default(''),
      landmark: z.string().trim().max(160).optional().default(''),
      city: z.string().trim().min(2, 'City is required').max(80),
      state: z.string().trim().max(80).optional().default('Maharashtra'),
      pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
      deliveryInstructions: z.string().trim().max(300).optional().default(''),
    })
    .optional(),
})

export const checkoutItemInputSchema = z.object({
  slug: z.string().trim().regex(SLUG_REGEX, 'Invalid product slug'),
  qty: z.coerce.number().int().min(1).max(50),
})

export const checkoutCustomerInputSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required').max(100),
  address: z.string().trim().min(5, 'Full delivery address is required').max(400),
  addressLine2: z.string().trim().max(200).optional().default(''),
  landmark: z.string().trim().max(160).optional().default(''),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().max(80).optional().default(''),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
  deliveryInstructions: z.string().trim().max(300).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
})

export const checkoutPayloadSchema = z.object({
  items: z
    .array(
      z.object({
        slug: z.string().trim().regex(SLUG_REGEX, 'Invalid product slug'),
        qty: z.coerce.number().int().min(1).max(50),
        itemType: z.enum(['standard', 'custom-hamper']).optional().default('standard'),
        hamperConfigSlug: z.string().trim().regex(SLUG_REGEX, 'Invalid hamper slug').optional(),
        addonSlugs: z
          .array(
            z.object({
              slug: z.string().trim().regex(SLUG_REGEX, 'Invalid add-on slug'),
              qty: z.coerce.number().int().min(1).max(10),
            }),
          )
          .max(15)
          .optional(),
        personalisation: z
          .object({
            giftNote: z.string().trim().max(250).optional().default(''),
            recipientName: z.string().trim().max(60).optional().default(''),
            senderName: z.string().trim().max(60).optional().default(''),
          })
          .optional(),
        substitutionPreference: z.enum(['confirm-whatsapp', 'artist-choice']).optional(),
      }),
    )
    .min(1)
    .max(50),
  customer: checkoutCustomerInputSchema,
  couponCode: z.string().trim().regex(COUPON_CODE_REGEX, 'Invalid coupon code').optional().default(''),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  personalisation: z
    .object({
      giftNote: z.string().trim().max(250).optional().default(''),
      recipientName: z.string().trim().max(60).optional().default(''),
      senderName: z.string().trim().max(60).optional().default(''),
    })
    .optional(),
  substitutionPreference: z.enum(['confirm-whatsapp', 'artist-choice']).optional(),
  requestedOnlineAmount: z.coerce.number().min(0).max(1_000_000).optional(),
  paymentChoice: z.enum(['full', 'partial']).optional(),
  paymentMethod: z
    .string()
    .trim()
    .optional()
    .superRefine((val, ctx) => {
      if (!val) return
      const lower = val.toLowerCase()
      if (lower === 'cod' || lower === 'cash' || lower === 'cash-on-delivery') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Cash on Delivery is not supported. Bloom Blossom accepts prepaid orders only.',
        })
        return
      }
      if (val !== 'razorpay' && val !== 'prepaid-whatsapp') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Unsupported prepaid payment method.',
        })
      }
    }),
})

export const razorpayCreateOrderSchema = z.object({
  orderNumber: z.string().trim().regex(ORDER_NUMBER_REGEX, 'Invalid order number'),
})

export const razorpayVerifySchema = z.object({
  orderNumber: z.string().trim().regex(ORDER_NUMBER_REGEX, 'Invalid order number'),
  razorpay_order_id: z.string().trim().regex(/^[A-Za-z0-9_]{6,80}$/, 'Invalid Razorpay order id'),
  razorpay_payment_id: z.string().trim().regex(/^[A-Za-z0-9_]{6,80}$/, 'Invalid Razorpay payment id'),
  razorpay_signature: z.string().trim().regex(/^[a-fA-F0-9]{16,256}$/, 'Invalid Razorpay signature'),
})

export const refundRequestSchema = z.object({
  amountInr: z.coerce.number().int('Refund amount must be a whole rupee number').positive().optional(),
  reason: z.string().trim().max(240).optional().default('Admin issued refund'),
})

export const customerProfileUpdateSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name is required').max(60).optional(),
    lastName: z.string().trim().max(60).optional().default(''),
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
    email: z
      .string()
      .trim()
      .email('Enter a valid email address')
      .max(160)
      .optional()
      .or(z.literal('')),
  })
  .superRefine((val, ctx) => {
    if (!val.firstName?.trim() && !val.name?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'First name is required',
      })
    }
  })

export const customerAddressInputSchema = z.object({
  label: z.string().trim().min(1).max(40).optional().default('Delivery Address'),
  recipientName: z.string().trim().min(2).max(100).optional(),
  recipientPhone: z
    .string()
    .trim()
    .regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number')
    .optional()
    .or(z.literal('')),
  address: z.string().trim().min(5, 'Full delivery address is required').max(400),
  addressLine2: z.string().trim().max(200).optional().default(''),
  landmark: z.string().trim().max(160).optional().default(''),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().max(80).optional().default(''),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
  deliveryInstructions: z.string().trim().max(300).optional().default(''),
  isDefault: z.boolean().optional().default(false),
})

export const customerAddressPatchSchema = z.object({
  label: z.string().trim().min(1).max(40).optional(),
  recipientName: z.string().trim().min(2).max(100).optional(),
  recipientPhone: z
    .string()
    .trim()
    .regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number')
    .optional()
    .or(z.literal('')),
  address: z.string().trim().min(5, 'Full delivery address is required').max(400).optional(),
  addressLine2: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(160).optional(),
  city: z.string().trim().min(2, 'City is required').max(80).optional(),
  state: z.string().trim().max(80).optional(),
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode').optional(),
  deliveryInstructions: z.string().trim().max(300).optional(),
  isDefault: z.boolean().optional(),
})

export const reviewCreateSchema = z.object({
  productSlug: z.string().trim().regex(SLUG_REGEX, 'Invalid product slug'),
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional().default(''),
  comment: z.string().trim().min(5, 'Please share a few words about your order').max(1000),
  images: z
    .array(
      z
        .string()
        .trim()
        .refine(
          (val) => isAllowedReviewCloudinaryUrl(val),
          'Only uploaded Cloudinary review image URLs are accepted for reviews',
        ),
    )
    .max(4)
    .optional()
    .default([]),
})

export const newsletterSubscribeSchema = z
  .object({
    contact: z.string().trim().min(5).max(160),
    channel: z.enum(['email', 'whatsapp']).optional().default('email'),
    name: z.string().trim().max(100).optional().default(''),
    source: z.string().trim().max(60).optional().default('footer'),
  })
  .superRefine((val, ctx) => {
    if (val.channel === 'email') {
      const ok = z.string().email().safeParse(val.contact).success
      if (!ok) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid email address' })
      }
    } else {
      const clean = val.contact.replace(/[\s-]/g, '')
      if (!/^(\+91)?[6-9]\d{9}$/.test(clean)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Enter a valid 10-digit Indian WhatsApp number',
        })
      }
    }
  })

export const contactInquirySchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(100),
  phone: z
    .string()
    .trim()
    .regex(/^(\+91)?[\s-]*[6-9][\d\s-]{9,13}$/, 'Enter a valid mobile number'),
  email: z.string().trim().email().max(160).optional().or(z.literal('')),
  message: z.string().trim().min(5, 'Message is required').max(1000),
  channel: z.enum(['web', 'whatsapp']).optional().default('web'),
})

export const substitutionApprovalSchema = z.object({
  approved: z.boolean(),
  note: z.string().trim().max(300).optional().default(''),
})

export const quickInventoryUpdateSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  price: z.coerce.number().positive('Price must be positive'),
  originalPrice: z
    .union([z.coerce.number().min(0), z.literal(''), z.undefined(), z.null()])
    .transform((v) => (v === '' || v === undefined || v === null ? undefined : Number(v))),
  stockQuantity: z.coerce.number().int().min(0),
  lowStockThreshold: z.coerce.number().int().min(0).default(3),
  trackInventory: z.boolean(),
  inStock: z.boolean(),
  costPrice: z
    .union([z.coerce.number().min(0), z.literal(''), z.undefined(), z.null()])
    .transform((v) => (v === '' || v === undefined || v === null ? undefined : Number(v)))
    .optional(),
})

export const hamperConfigAdminSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug must use lowercase letters, numbers, and hyphens'),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().default(''),
  baseProductSlugs: z.array(z.string().trim().min(1)).default([]),
  allowedAddonSlugs: z.array(z.string().trim().min(1)).default([]),
  basePackagingFee: z.coerce.number().min(0).default(0),
  discountPercent: z.coerce.number().min(0).max(50).default(0),
  maxAddons: z.coerce.number().int().min(1).max(15).default(5),
  allowPersonalisation: z.boolean().default(true),
  active: z.boolean().default(true),
  featured: z.boolean().default(false),
})

export const siteSettingsUpdateSchema = z.object({
  contactPhone: z.string().trim().min(7).max(20),
  contactEmail: z.string().trim().email().max(160),
  contactAddress: z.string().trim().min(5).max(400),
  showFloatingWhatsApp: z.boolean(),
  showBestSellers: z.boolean(),
  showTestimonials: z.boolean(),
  freeShippingThresholdLocal: z.coerce.number().min(0),
  freeShippingThresholdPanIndia: z.coerce.number().min(0),
  localShippingFee: z.coerce.number().min(0),
  panIndiaShippingFee: z.coerce.number().min(0),
  localPincodePrefixes: z.array(z.string().trim().regex(/^\d{3,6}$/)).min(1),
  customHamperEnabled: z.boolean(),
  couponsEnabled: z.boolean(),
  reviewsRequireApproval: z.boolean(),
  storeMode: z.enum(['NORMAL', 'PAUSE_NEW_ORDERS', 'MAINTENANCE_MODE']).optional().default('NORMAL'),
  maintenanceMessage: z.string().trim().max(400).optional().default(''),
  storeModeReason: z.string().trim().max(300).optional().default(''),
  storeModeConfirm: z.boolean().optional(),
  partialPaymentEnabled: z.boolean().optional().default(false),
  partialPaymentMinAdvance: z.coerce.number().min(0).max(1_000_000).optional().default(1500),
  partialPaymentFee: z.coerce.number().min(0).max(1_000_000).optional().default(0),
})

export const offlineBalanceReceiptSchema = z.object({
  orderNumber: z.string().trim().regex(ORDER_NUMBER_REGEX, 'Invalid order number'),
  amount: z.coerce.number().positive('Collected amount must be positive').max(1_000_000),
  method: z.enum(['cash-at-handover', 'upi-direct', 'bank-transfer']),
  referenceNumber: z.string().trim().max(120).optional().default(''),
  note: z.string().trim().max(300).optional().default(''),
})

export const adminUserCreateSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{3,40}$/, 'Username must be 3–40 characters (letters, numbers, _, ., -)'),
  displayName: z.string().trim().min(2).max(80),
  role: z.enum(['owner', 'admin', 'staff']),
  password: z.string().min(10, 'Password must be at least 10 characters').max(128),
})

export const orderStatusSchema = z.enum(ORDER_STATUSES as [string, ...string[]])

export const orderFulfillmentSchema = z.object({
  paymentStatus: z
    .enum(['pending', 'paid', 'failed', 'partially-refunded', 'refunded'])
    .optional(),
  courierName: z.string().trim().max(80).optional(),
  awbCode: z.string().trim().max(80).optional(),
  trackingUrl: z
    .string()
    .trim()
    .max(400)
    .refine((v) => !v || /^https?:\/\//i.test(v), 'Tracking URL must start with http:// or https://')
    .optional(),
  substitutionNote: z.string().trim().max(300).optional(),
})

export const substitutionPreferenceSchema = z.enum(['confirm-whatsapp', 'artist-choice'])

export const personalisationSchema = z.object({
  giftNote: z.string().trim().max(250).optional().default(''),
  recipientName: z.string().trim().max(60).optional().default(''),
  senderName: z.string().trim().max(60).optional().default(''),
})

export const hamperAddonInputSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  qty: z.coerce.number().int().min(1).max(10),
})

export const hamperCalculateSchema = z.object({
  configSlug: z.string().trim().min(1).max(120).optional(),
  baseSlug: z.string().trim().min(1).max(120),
  addons: z.array(hamperAddonInputSchema).max(15).optional().default([]),
  quantity: z.coerce.number().int().min(1).max(20).optional().default(1),
  personalisation: personalisationSchema.optional(),
  substitutionPreference: substitutionPreferenceSchema.optional().default('confirm-whatsapp'),
})

export const cartSyncItemSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  qty: z.coerce.number().int().min(1).max(50),
  itemType: z.enum(['standard', 'custom-hamper']).optional().default('standard'),
  hamperConfigSlug: z.string().trim().max(120).optional(),
  addonSlugs: z.array(hamperAddonInputSchema).max(15).optional(),
  personalisation: personalisationSchema.optional(),
  substitutionPreference: substitutionPreferenceSchema.optional(),
})

export const cartSyncSchema = z.object({
  items: z.array(cartSyncItemSchema).max(50),
  giftNote: z.string().trim().max(250).optional().default(''),
  substitutionPreference: substitutionPreferenceSchema.optional().default('confirm-whatsapp'),
  couponCode: z.string().trim().max(40).optional().default(''),
})

export const pricingQuoteSchema = z.object({
  items: z.array(cartSyncItemSchema).min(1).max(50),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter a valid 6-digit pincode')
    .optional(),
  couponCode: z.string().trim().max(40).optional().default(''),
  requestedOnlineAmount: z.coerce.number().min(0).max(1_000_000).optional(),
  paymentChoice: z.enum(['full', 'partial']).optional(),
})

export const wishlistSyncSchema = z.object({
  slugs: z.array(z.string().trim().min(1).max(120)).max(100),
})

export const wishlistToggleSchema = z.object({
  slug: z.string().trim().min(1).max(120),
})

export const catalogQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
  category: z.string().trim().max(120).optional().default(''),
  occasion: z
    .enum(['birthday', 'anniversary', 'wedding', 'celebration', 'just-because'])
    .optional(),
  budget: z.enum(['under-899', '900-1499', '1500-plus', 'any']).optional().default('any'),
  minPrice: z.coerce.number().min(0).max(1_000_000).optional(),
  maxPrice: z.coerce.number().min(0).max(1_000_000).optional(),
  age: z.enum(['all', 'new', 'older']).optional().default('all'),
  trendingOnly: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((v) => v === true || v === 'true'),
  sort: z
    .enum(['featured', 'newest', 'oldest', 'trending', 'price-asc', 'price-desc'])
    .optional()
    .default('featured'),
  inStockOnly: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((v) => v === true || v === 'true'),
  shippingType: z.enum(['local-fresh', 'pan-india']).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
})

export const couponAdminSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,32}$/, 'Code must be 3–32 alphanumeric characters'),
  description: z.string().trim().max(240).optional().default(''),
  discountType: z.enum(['percent', 'flat']),
  discountValue: z.coerce.number().positive(),
  minOrderAmount: z.coerce.number().min(0).optional().default(0),
  maxDiscountAmount: z.coerce.number().min(0).optional(),
  usageLimit: z.coerce.number().int().min(1).optional(),
  perCustomerLimit: z.coerce.number().int().min(1).max(100).optional().default(1),
  startsAt: z.string().trim().optional(),
  expiresAt: z.string().trim().optional(),
  active: z.boolean().optional().default(true),
})
