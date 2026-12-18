import { cachedFetch } from '@/backend/cache/ttl-cache'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { CouponModel, OrderModel, SiteSettingsModel } from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'
import type { Product } from '@/shared/types/catalog'
import { DEFAULT_SITE_SETTINGS, type SiteSettings } from '@/shared/types/commerce'

export const SETTINGS_CACHE_TAG = 'site-settings'

const fetchCachedSettings = () =>
  cachedFetch(
    'site-settings-v2',
    60,
    [SETTINGS_CACHE_TAG],
    async (): Promise<SiteSettings> => {
      await connectToDatabase()
      const doc = await SiteSettingsModel.findOne({ key: 'default' })
        .select('-_id -__v -key -createdAt -updatedAt')
        .lean<Partial<SiteSettings>>()
      return normalizeSiteSettings(doc)
    },
  )

function normalizeSiteSettings(doc?: Partial<SiteSettings> | null): SiteSettings {
  if (!doc) return DEFAULT_SITE_SETTINGS
  const storeMode =
    doc.storeMode === 'PAUSE_NEW_ORDERS' || doc.storeMode === 'MAINTENANCE_MODE'
      ? doc.storeMode
      : 'NORMAL'
  return {
    ...DEFAULT_SITE_SETTINGS,
    ...doc,
    storeMode,
    maintenanceMessage:
      doc.maintenanceMessage?.trim() || DEFAULT_SITE_SETTINGS.maintenanceMessage,
    storeModeReason: doc.storeModeReason ?? '',
    ...(doc.storeModeUpdatedAt
      ? { storeModeUpdatedAt: new Date(doc.storeModeUpdatedAt).toISOString() }
      : {}),
    partialPaymentEnabled: Boolean(doc.partialPaymentEnabled),
    partialPaymentMinAdvance:
      typeof doc.partialPaymentMinAdvance === 'number' &&
      Number.isFinite(doc.partialPaymentMinAdvance) &&
      doc.partialPaymentMinAdvance >= 0
        ? doc.partialPaymentMinAdvance
        : DEFAULT_SITE_SETTINGS.partialPaymentMinAdvance,
    partialPaymentFee:
      typeof doc.partialPaymentFee === 'number' &&
      Number.isFinite(doc.partialPaymentFee) &&
      doc.partialPaymentFee >= 0
        ? doc.partialPaymentFee
        : DEFAULT_SITE_SETTINGS.partialPaymentFee,
    localPincodePrefixes: doc.localPincodePrefixes?.length
      ? doc.localPincodePrefixes
      : DEFAULT_SITE_SETTINGS.localPincodePrefixes,
  }
}

export function assertStoreAcceptsNewOrders(settings: SiteSettings) {
  if (settings.storeMode === 'MAINTENANCE_MODE') {
    throw new AppError(
      settings.maintenanceMessage ||
        'Bloom Blossom is currently under maintenance. Please check back shortly.',
      503,
      'STORE_MAINTENANCE',
    )
  }
  if (settings.storeMode === 'PAUSE_NEW_ORDERS') {
    throw new AppError(
      settings.storeModeReason?.trim() ||
        'New orders are temporarily paused while our studio catches up on handcrafted bookings. Existing orders remain unaffected.',
      503,
      'STORE_ORDERS_PAUSED',
    )
  }
}

export async function getSiteSettings(): Promise<SiteSettings> {
  if (!isDbEnabled()) return DEFAULT_SITE_SETTINGS
  try {
    return await fetchCachedSettings()
  } catch (error) {
    console.warn('[settings] getSiteSettings fallback to defaults:', error)
    return DEFAULT_SITE_SETTINGS
  }
}

export async function getLiveSiteSettings(): Promise<SiteSettings> {
  if (!isDbEnabled()) return DEFAULT_SITE_SETTINGS
  try {
    await connectToDatabase()
    const doc = await SiteSettingsModel.findOne({ key: 'default' })
      .select('-_id -__v -key -createdAt -updatedAt')
      .lean<Partial<SiteSettings>>()
    return normalizeSiteSettings(doc)
  } catch (error) {
    console.warn('[settings] getLiveSiteSettings fallback to defaults:', error)
    return DEFAULT_SITE_SETTINGS
  }
}

export type ShippingZone = 'local-mumbai-thane' | 'pan-india'

export function detectShippingZone(
  pincode: string | undefined,
  settings: SiteSettings,
): ShippingZone {
  if (!pincode) return 'local-mumbai-thane'
  const clean = pincode.trim()
  const isLocal = settings.localPincodePrefixes.some((prefix) => clean.startsWith(prefix))
  return isLocal ? 'local-mumbai-thane' : 'pan-india'
}

export function isLocalFreshProduct(product: Pick<Product, 'shippingType' | 'categories'>): boolean {
  if (product.shippingType === 'local-fresh') return true
  if (product.shippingType === 'pan-india') return false
  return product.categories.includes('real')
}

export function validateDeliveryCompatibility(
  products: Array<Pick<Product, 'name' | 'shippingType' | 'categories'>>,
  zone: ShippingZone,
): { compatible: boolean; incompatibleNames: string[] } {
  if (zone === 'local-mumbai-thane') {
    return { compatible: true, incompatibleNames: [] }
  }
  const incompatibleNames = products
    .filter((p) => isLocalFreshProduct(p))
    .map((p) => p.name)
  return {
    compatible: incompatibleNames.length === 0,
    incompatibleNames,
  }
}

export function calculateShippingFee(
  subtotalAfterDiscount: number,
  zone: ShippingZone,
  settings: SiteSettings,
): number {
  const safeSubtotal = Math.max(0, subtotalAfterDiscount)
  if (safeSubtotal <= 0) return 0
  if (zone === 'local-mumbai-thane') {
    return settings.freeShippingThresholdLocal > 0 &&
      safeSubtotal >= settings.freeShippingThresholdLocal
      ? 0
      : settings.localShippingFee
  }
  return settings.freeShippingThresholdPanIndia > 0 &&
    safeSubtotal >= settings.freeShippingThresholdPanIndia
    ? 0
    : settings.panIndiaShippingFee
}

export type CouponEvaluation = {
  valid: boolean
  code?: string
  discountAmount: number
  reason?: string
}

export async function evaluateCouponForCustomer(params: {
  code: string | undefined
  subtotal: number
  uid?: string
  settings: SiteSettings
}): Promise<CouponEvaluation> {
  const rawCode = params.code?.trim().toUpperCase()
  if (!rawCode) return { valid: true, discountAmount: 0 }

  if (!params.settings.couponsEnabled) {
    return { valid: false, discountAmount: 0, reason: 'Coupons are currently disabled.' }
  }

  if (!isDbEnabled()) {
    return { valid: false, discountAmount: 0, reason: 'Invalid coupon code.' }
  }

  await connectToDatabase()
  const coupon = await CouponModel.findOne({ code: rawCode, active: true }).lean()
  if (!coupon) {
    return { valid: false, discountAmount: 0, reason: `Coupon "${rawCode}" is invalid or inactive.` }
  }

  const now = Date.now()
  if (coupon.startsAt && new Date(coupon.startsAt).getTime() > now) {
    return { valid: false, discountAmount: 0, reason: `Coupon "${rawCode}" is not active yet.` }
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < now) {
    return { valid: false, discountAmount: 0, reason: `Coupon "${rawCode}" has expired.` }
  }
  if (params.subtotal < (coupon.minOrderAmount ?? 0)) {
    return {
      valid: false,
      discountAmount: 0,
      reason: `Minimum order of ₹${coupon.minOrderAmount} required for "${rawCode}".`,
    }
  }
  if (typeof coupon.usageLimit === 'number' && coupon.usedCount >= coupon.usageLimit) {
    return { valid: false, discountAmount: 0, reason: `Coupon "${rawCode}" usage limit reached.` }
  }

  if (params.uid && typeof coupon.perCustomerLimit === 'number') {
    const now = new Date()
    const usedByUser = await OrderModel.countDocuments({
      'customer.uid': params.uid,
      couponCode: rawCode,
      status: { $nin: ['cancelled', 'refunded'] },
      $or: [
        { paymentStatus: 'paid' },
        {
          status: {
            $in: ['confirmed', 'preparing', 'ready-for-dispatch', 'out-for-delivery', 'delivered'],
          },
        },
        {
          status: 'pending',
          paymentStatus: { $in: ['pending', 'failed'] },
          expiresAt: { $gt: now },
        },
      ],
    })
    if (usedByUser >= coupon.perCustomerLimit) {
      return {
        valid: false,
        discountAmount: 0,
        reason: `You have already used coupon "${rawCode}".`,
      }
    }
  }

  let discount =
    coupon.discountType === 'percent'
      ? Math.round((params.subtotal * coupon.discountValue) / 100)
      : Math.round(coupon.discountValue)

  if (typeof coupon.maxDiscountAmount === 'number' && coupon.maxDiscountAmount >= 0) {
    discount = Math.min(discount, coupon.maxDiscountAmount)
  }
  discount = Math.max(0, Math.min(params.subtotal, discount))

  return {
    valid: true,
    code: rawCode,
    discountAmount: discount,
  }
}

export async function incrementCouponUsage(code: string) {
  if (!code || !isDbEnabled()) return
  await connectToDatabase()
  const now = new Date()
  const updated = await CouponModel.findOneAndUpdate(
    {
      code: code.toUpperCase(),
      active: true,
      $and: [
        { $or: [{ startsAt: { $exists: false } }, { startsAt: null }, { startsAt: { $lte: now } }] },
        { $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gte: now } }] },
        { $or: [{ usageLimit: { $exists: false } }, { usageLimit: null }, { $expr: { $lt: ['$usedCount', '$usageLimit'] } }] },
      ],
    },
    { $inc: { usedCount: 1 } },
    { returnDocument: 'after' },
  ).lean()
  if (!updated) {
    throw new AppError(`Coupon "${code}" is no longer available.`, 409, 'COUPON_EXHAUSTED')
  }
}

export async function releaseCouponUsage(code: string) {
  if (!code || !isDbEnabled()) return
  await connectToDatabase()
  await CouponModel.updateOne(
    { code: code.toUpperCase(), usedCount: { $gt: 0 } },
    { $inc: { usedCount: -1 } },
  )
}
