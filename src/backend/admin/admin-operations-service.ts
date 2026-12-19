import mongoose from 'mongoose'
import { invalidateCacheTags } from '@/backend/cache/ttl-cache'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import bcrypt from 'bcryptjs'
import {
  AdminUserModel,
  CategoryModel,
  ContactInquiryModel,
  CouponModel,
  HamperConfigModel,
  NewsletterSubscriberModel,
  OrderModel,
  PaymentModel,
  ProductModel,
  ReviewModel,
  SiteSettingsModel,
  UserModel,
} from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'
import { getRecentAuditLogs, logAdminAction } from '@/backend/admin/audit-service'
import { getAllProductsForAdmin, getCategories, getProducts } from '@/backend/catalog/catalog-service'
import { revokeCustomerSubject } from '@/backend/auth/customer-auth'
import { toOrder } from '@/backend/orders/order-service'
import { getLiveSiteSettings } from '@/backend/catalog/pricing-service'
import { recalculateProductRating } from '@/backend/customers/engagement-service'
import { deleteCloudinaryAssets, extractCloudinaryPublicId } from '@/backend/media/cloudinary'
import {
  adminUserCreateSchema,
  couponAdminSchema,
  hamperConfigAdminSchema,
  quickInventoryUpdateSchema,
  siteSettingsUpdateSchema,
} from '@/backend/validation/schemas'
import type {
  AdminAuditLogRecord,
  AdminRole,
  AdminUserRecord,
  ContactInquiryRecord,
  CouponRecord,
  HamperConfig,
  NewsletterSubscriberRecord,
  PaymentRecord,
  PaymentStatusRecord,
  ReviewRecord,
  ReviewStatus,
  SiteSettings,
} from '@/shared/types/commerce'
import type { Order } from '@/shared/types/order'
import type { Product } from '@/shared/types/catalog'

function requireDb() {
  if (!isDbEnabled()) {
    throw new AppError('Connect MongoDB (MONGODB_URI) to perform admin mutations.', 503, 'DB_DISABLED')
  }
}

export type DailyRevenuePoint = {
  date: string
  label: string
  revenue: number
  orders: number
}

export type TopProductStat = {
  slug: string
  name: string
  unitsSold: number
  revenue: number
  isFastSelling: boolean
}

export type CategoryAnalyticsStat = {
  slug: string
  name: string
  productCount: number
  inStockCount: number
  unitsSold: number
  revenue: number
}

export type AdminDashboardAnalytics = {
  totalProducts: number
  totalCategories: number
  bestSellerCount: number
  trendingCount: number
  totalOrders: number
  paidOrdersCount: number
  pendingOrdersCount: number
  cancelledOrdersCount: number
  refundedOrdersCount: number
  cancellationRatePercent: number
  paidRevenue: number
  last7DaysRevenue: number
  last7DaysOrders: number
  last30DaysRevenue: number
  averageOrderValue: number
  pendingDispatchCount: number
  pendingReviewsCount: number
  totalCustomers: number
  newsletterCount: number
  dailyRevenueTrend: DailyRevenuePoint[]
  topProducts: TopProductStat[]
  categoryBreakdown: CategoryAnalyticsStat[]
  paymentBreakdown: {
    razorpayOrders: number
    whatsappOrders: number
    paidRevenue: number
    pendingRevenue: number
  }
  zoneBreakdown: {
    localOrders: number
    panIndiaOrders: number
  }
  couponStats: {
    activeCount: number
    totalRedemptions: number
  }
  costMarginSummary?: {
    productsWithCost: number
    avgMarginPercent: number
  }
  lowStockProducts: Product[]
  recentOrders: Order[]
  recentAuditLogs: AdminAuditLogRecord[]
  statusBreakdown: Record<string, number>
}

function buildEmpty14DayTrend(): DailyRevenuePoint[] {
  const days: DailyRevenuePoint[] = []
  const now = new Date()
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000)
    const key = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    const label = d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      timeZone: 'Asia/Kolkata',
    })
    days.push({ date: key, label, revenue: 0, orders: 0 })
  }
  return days
}

export async function getAdminDashboardAnalytics(
  includeMargin = false,
): Promise<AdminDashboardAnalytics> {
  const [products, categories, adminProducts] = await Promise.all([
    getProducts(),
    getCategories(),
    includeMargin ? getAllProductsForAdmin(true) : Promise.resolve([]),
  ])

  const trendingProducts = products.filter((p) => p.isFastSelling || p.tags?.includes('trending'))

  const baseCategoryBreakdown = (
    salesBySlug: Map<string, { units: number; revenue: number }>,
  ): CategoryAnalyticsStat[] =>
    categories
      .map((c) => {
        const catProducts = products.filter((p) => p.categories.includes(c.slug))
        let unitsSold = 0
        let revenue = 0
        for (const p of catProducts) {
          const s = salesBySlug.get(p.slug)
          if (s) {
            unitsSold += s.units
            revenue += s.revenue
          }
        }
        return {
          slug: c.slug,
          name: c.name,
          productCount: catProducts.length,
          inStockCount: catProducts.filter((p) => p.inStock !== false).length,
          unitsSold,
          revenue,
        }
      })
      .sort((a, b) => b.revenue - a.revenue || b.productCount - a.productCount)

  const computeMarginSummary = () => {
    if (!includeMargin) return undefined
    const priced = adminProducts.filter(
      (p) => typeof p.costPrice === 'number' && p.costPrice >= 0 && p.price > 0,
    )
    if (priced.length === 0) return { productsWithCost: 0, avgMarginPercent: 0 }
    const avg =
      priced.reduce((sum, p) => sum + ((p.price - p.costPrice!) / p.price) * 100, 0) / priced.length
    return {
      productsWithCost: priced.length,
      avgMarginPercent: Math.round(avg * 10) / 10,
    }
  }

  if (!isDbEnabled()) {
    return {
      totalProducts: products.length,
      totalCategories: categories.length,
      bestSellerCount: products.filter((p) => p.bestSeller).length,
      trendingCount: trendingProducts.length,
      totalOrders: 0,
      paidOrdersCount: 0,
      pendingOrdersCount: 0,
      cancelledOrdersCount: 0,
      refundedOrdersCount: 0,
      cancellationRatePercent: 0,
      paidRevenue: 0,
      last7DaysRevenue: 0,
      last7DaysOrders: 0,
      last30DaysRevenue: 0,
      averageOrderValue: 0,
      pendingDispatchCount: 0,
      pendingReviewsCount: 0,
      totalCustomers: 0,
      newsletterCount: 0,
      dailyRevenueTrend: buildEmpty14DayTrend(),
      topProducts: [],
      categoryBreakdown: baseCategoryBreakdown(new Map()),
      paymentBreakdown: {
        razorpayOrders: 0,
        whatsappOrders: 0,
        paidRevenue: 0,
        pendingRevenue: 0,
      },
      zoneBreakdown: {
        localOrders: 0,
        panIndiaOrders: 0,
      },
      couponStats: { activeCount: 0, totalRedemptions: 0 },
      ...(includeMargin ? { costMarginSummary: computeMarginSummary() } : {}),
      lowStockProducts: products.filter(
        (p) => p.inStock === false || (p.trackInventory && (p.stockQuantity ?? 0) <= (p.lowStockThreshold ?? 3)),
      ),
      recentOrders: [],
      recentAuditLogs: [],
      statusBreakdown: {},
    }
  }

  await connectToDatabase()
  const nowMs = Date.now()
  const sevenDaysAgo = new Date(nowMs - 7 * 24 * 60 * 60 * 1000)
  const fourteenDaysAgo = new Date(nowMs - 14 * 24 * 60 * 60 * 1000)
  const thirtyDaysAgo = new Date(nowMs - 30 * 24 * 60 * 60 * 1000)

  const [
    totalOrders,
    paidStats,
    recent7Stats,
    recent30Stats,
    pendingOrdersCount,
    pendingDispatchCount,
    pendingReviewsCount,
    totalCustomers,
    newsletterCount,
    statusAgg,
    dailyAgg,
    topProductsAgg,
    paymentMethodAgg,
    pendingRevAgg,
    zoneAgg,
    couponAgg,
    recentOrderDocs,
    recentAuditLogs,
  ] = await Promise.all([
    OrderModel.countDocuments(),
    OrderModel.aggregate<{ revenue: number; count: number }>([
      { $match: { paymentStatus: 'paid', status: { $ne: 'refunded' } } },
      {
        $group: {
          _id: null,
          revenue: {
            $sum: {
              $cond: [
                { $eq: ['$isPartialPaymentOrder', true] },
                { $add: [{ $ifNull: ['$onlinePaidAmount', 0] }, { $ifNull: ['$offlineCollectedAmount', 0] }] },
                { $ifNull: ['$totalAmount', '$subtotal'] },
              ],
            },
          },
          count: { $sum: 1 },
        },
      },
    ]),
    OrderModel.aggregate<{ revenue: number; count: number }>([
      {
        $match: {
          paymentStatus: 'paid',
          status: { $ne: 'refunded' },
          createdAt: { $gte: sevenDaysAgo },
        },
      },
      {
        $group: {
          _id: null,
          revenue: {
            $sum: {
              $cond: [
                { $eq: ['$isPartialPaymentOrder', true] },
                { $add: [{ $ifNull: ['$onlinePaidAmount', 0] }, { $ifNull: ['$offlineCollectedAmount', 0] }] },
                { $ifNull: ['$totalAmount', '$subtotal'] },
              ],
            },
          },
          count: { $sum: 1 },
        },
      },
    ]),
    OrderModel.aggregate<{ revenue: number }>([
      {
        $match: {
          paymentStatus: 'paid',
          status: { $ne: 'refunded' },
          createdAt: { $gte: thirtyDaysAgo },
        },
      },
      {
        $group: {
          _id: null,
          revenue: {
            $sum: {
              $cond: [
                { $eq: ['$isPartialPaymentOrder', true] },
                { $add: [{ $ifNull: ['$onlinePaidAmount', 0] }, { $ifNull: ['$offlineCollectedAmount', 0] }] },
                { $ifNull: ['$totalAmount', '$subtotal'] },
              ],
            },
          },
        },
      },
    ]),
    OrderModel.countDocuments({ status: 'pending' }),
    OrderModel.countDocuments({
      status: { $in: ['confirmed', 'preparing', 'ready-for-dispatch'] },
      awbCode: { $in: [null, ''] },
    }),
    ReviewModel.countDocuments({ status: 'pending' }),
    UserModel.countDocuments(),
    NewsletterSubscriberModel.countDocuments({ status: 'subscribed' }),
    OrderModel.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    OrderModel.aggregate<{ _id: string; revenue: number; orders: number }>([
      {
        $match: {
          createdAt: { $gte: fourteenDaysAgo },
          status: { $nin: ['cancelled', 'refunded'] },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } },
          revenue: {
            $sum: {
              $cond: [
                { $eq: ['$paymentStatus', 'paid'] },
                {
                  $cond: [
                    { $eq: ['$isPartialPaymentOrder', true] },
                    { $add: [{ $ifNull: ['$onlinePaidAmount', 0] }, { $ifNull: ['$offlineCollectedAmount', 0] }] },
                    { $ifNull: ['$totalAmount', '$subtotal'] },
                  ],
                },
                0,
              ],
            },
          },
          orders: { $sum: 1 },
        },
      },
    ]),
    OrderModel.aggregate<{ _id: string; name: string; unitsSold: number; revenue: number }>([
      {
        $match: {
          status: { $nin: ['cancelled', 'refunded'] },
        },
      },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.slug',
          name: { $last: '$items.name' },
          unitsSold: { $sum: '$items.quantity' },
          revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } },
        },
      },
      { $sort: { unitsSold: -1, revenue: -1 } },
      { $limit: 50 },
    ]),
    OrderModel.aggregate<{ _id: string; count: number }>([
      { $group: { _id: { $ifNull: ['$paymentMethod', 'razorpay'] }, count: { $sum: 1 } } },
    ]),
    OrderModel.aggregate<{ revenue: number }>([
      { $match: { paymentStatus: 'pending', status: { $nin: ['cancelled', 'refunded'] } } },
      { $group: { _id: null, revenue: { $sum: { $ifNull: ['$totalAmount', '$subtotal'] } } } },
    ]),
    OrderModel.aggregate<{ _id: string; count: number }>([
      { $group: { _id: { $ifNull: ['$shippingZone', 'pan-india'] }, count: { $sum: 1 } } },
    ]),
    CouponModel.aggregate<{ _id: boolean; count: number; redemptions: number }>([
      {
        $group: {
          _id: '$active',
          count: { $sum: 1 },
          redemptions: { $sum: { $ifNull: ['$usedCount', 0] } },
        },
      },
    ]),
    OrderModel.find().select('-__v').sort({ createdAt: -1 }).limit(8).lean(),
    getRecentAuditLogs(10),
  ])

  const paidRevenue = paidStats[0]?.revenue ?? 0
  const paidOrdersCount = paidStats[0]?.count ?? 0
  const last7DaysRevenue = recent7Stats[0]?.revenue ?? 0
  const last7DaysOrders = recent7Stats[0]?.count ?? 0
  const last30DaysRevenue = recent30Stats[0]?.revenue ?? 0
  const averageOrderValue = paidOrdersCount > 0 ? Math.round(paidRevenue / paidOrdersCount) : 0
  const statusBreakdown = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]))
  const cancelledOrdersCount = statusBreakdown.cancelled ?? 0
  const refundedOrdersCount = statusBreakdown.refunded ?? 0
  const cancellationRatePercent =
    totalOrders > 0 ? Math.round(((cancelledOrdersCount + refundedOrdersCount) / totalOrders) * 1000) / 10 : 0

  const trendMap = new Map(dailyAgg.map((d) => [d._id, d]))
  const dailyRevenueTrend = buildEmpty14DayTrend().map((pt) => {
    const hit = trendMap.get(pt.date)
    return hit ? { ...pt, revenue: hit.revenue, orders: hit.orders } : pt
  })

  const productBySlug = new Map(products.map((p) => [p.slug, p]))
  const salesBySlug = new Map<string, { units: number; revenue: number }>()
  for (const row of topProductsAgg) {
    if (row._id) salesBySlug.set(row._id, { units: row.unitsSold, revenue: row.revenue })
  }

  const topProducts: TopProductStat[] = topProductsAgg.slice(0, 8).map((row) => {
    const live = productBySlug.get(row._id)
    return {
      slug: row._id,
      name: row.name || live?.name || row._id,
      unitsSold: row.unitsSold,
      revenue: Math.round(row.revenue),
      isFastSelling: Boolean(live?.isFastSelling || row.unitsSold >= 3),
    }
  })

  const pmMap = new Map(paymentMethodAgg.map((r) => [r._id, r.count]))
  const zoneMap = new Map(zoneAgg.map((r) => [r._id, r.count]))
  const activeCouponRow = couponAgg.find((c) => c._id === true)
  const totalCouponRedemptions = couponAgg.reduce((sum, c) => sum + (c.redemptions ?? 0), 0)

  const lowStockProducts = products.filter(
    (p) =>
      p.inStock === false ||
      (Boolean(p.trackInventory) && (p.stockQuantity ?? 0) <= (p.lowStockThreshold ?? 3)),
  )

  return {
    totalProducts: products.length,
    totalCategories: categories.length,
    bestSellerCount: products.filter((p) => p.bestSeller).length,
    trendingCount: trendingProducts.length,
    totalOrders,
    paidOrdersCount,
    pendingOrdersCount,
    cancelledOrdersCount,
    refundedOrdersCount,
    cancellationRatePercent,
    paidRevenue,
    last7DaysRevenue,
    last7DaysOrders,
    last30DaysRevenue,
    averageOrderValue,
    pendingDispatchCount,
    pendingReviewsCount,
    totalCustomers,
    newsletterCount,
    dailyRevenueTrend,
    topProducts,
    categoryBreakdown: baseCategoryBreakdown(salesBySlug),
    paymentBreakdown: {
      razorpayOrders: pmMap.get('razorpay') ?? 0,
      whatsappOrders: pmMap.get('prepaid-whatsapp') ?? 0,
      paidRevenue,
      pendingRevenue: pendingRevAgg[0]?.revenue ?? 0,
    },
    zoneBreakdown: {
      localOrders: zoneMap.get('local-mumbai-thane') ?? 0,
      panIndiaOrders: zoneMap.get('pan-india') ?? 0,
    },
    couponStats: {
      activeCount: activeCouponRow?.count ?? 0,
      totalRedemptions: totalCouponRedemptions,
    },
    ...(includeMargin ? { costMarginSummary: computeMarginSummary() } : {}),
    lowStockProducts,
    recentOrders: recentOrderDocs.map((d) => toOrder(d as unknown as Parameters<typeof toOrder>[0])),
    recentAuditLogs,
    statusBreakdown,
  }
}

export async function quickUpdateProductInventoryAndPricing(
  raw: unknown,
  ip?: string,
  actor?: { adminRole?: string; adminId?: string },
) {
  requireDb()
  const parsed = quickInventoryUpdateSchema.safeParse(raw)
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Invalid inventory update', 400, 'VALIDATION_ERROR')
  }

  await connectToDatabase()
  const canManagePricing = actor?.adminRole !== 'staff'
  const { slug, price, originalPrice, stockQuantity, lowStockThreshold, trackInventory, inStock, costPrice } =
    parsed.data

  const setFields: Record<string, unknown> = {
    stockQuantity,
    lowStockThreshold,
    trackInventory,
    inStock: trackInventory && stockQuantity === 0 ? false : inStock,
  }
  const unsetFields: Record<string, 1> = {}

  if (canManagePricing) {
    setFields.price = price
    if (typeof originalPrice === 'number' && originalPrice > price) {
      setFields.originalPrice = originalPrice
      setFields.discountAmount = Math.round((originalPrice - price) * 100) / 100
      setFields.discountPercent = Math.min(
        95,
        Math.round(((originalPrice - price) / originalPrice) * 100),
      )
    } else if (typeof originalPrice === 'number' && originalPrice > 0) {
      setFields.originalPrice = originalPrice
      unsetFields.discountAmount = 1
      unsetFields.discountPercent = 1
    } else {
      unsetFields.originalPrice = 1
      unsetFields.discountAmount = 1
      unsetFields.discountPercent = 1
    }
    if (typeof costPrice === 'number' && costPrice >= 0) {
      setFields.costPrice = costPrice
    } else if (
      raw &&
      typeof raw === 'object' &&
      'costPrice' in raw &&
      ((raw as Record<string, unknown>).costPrice === '' ||
        (raw as Record<string, unknown>).costPrice === null)
    ) {
      unsetFields.costPrice = 1
    }
  }

  const updated = await ProductModel.findOneAndUpdate(
    { slug },
    {
      $set: setFields,
      ...(Object.keys(unsetFields).length ? { $unset: unsetFields } : {}),
    },
    { returnDocument: 'after' },
  ).lean()

  if (!updated) {
    throw new AppError(`Product "${slug}" not found.`, 404, 'PRODUCT_NOT_FOUND')
  }

  await logAdminAction({
    action: 'inventory.quick_update',
    entityType: 'product',
    entityId: slug,
    actorRole: actor?.adminRole,
    actorId: actor?.adminId,
    summary: `Updated "${slug}": ₹${canManagePricing ? price : updated.price}, stock=${stockQuantity}, tracked=${trackInventory}, inStock=${setFields.inStock}`,
    ip,
  })
}

export async function getAllHamperConfigsAdmin(): Promise<HamperConfig[]> {
  if (!isDbEnabled()) return []
  await connectToDatabase()
  const docs = await HamperConfigModel.find().select('-__v').sort({ featured: -1, createdAt: -1 }).lean()
  return docs.map((d) => ({
    slug: d.slug,
    title: d.title,
    description: d.description ?? '',
    baseProductSlugs: d.baseProductSlugs ?? [],
    allowedAddonSlugs: d.allowedAddonSlugs ?? [],
    basePackagingFee: d.basePackagingFee ?? 0,
    discountPercent: d.discountPercent ?? 0,
    maxAddons: d.maxAddons ?? 5,
    allowPersonalisation: d.allowPersonalisation ?? true,
    active: d.active ?? true,
    featured: Boolean(d.featured),
  }))
}

export async function upsertHamperConfigAdmin(raw: unknown, ip?: string) {
  requireDb()
  const parsed = hamperConfigAdminSchema.safeParse(raw)
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Invalid hamper configuration', 400, 'VALIDATION_ERROR')
  }
  await connectToDatabase()
  await HamperConfigModel.updateOne(
    { slug: parsed.data.slug },
    { $set: parsed.data },
    { upsert: true },
  )
  await logAdminAction({
    action: 'hamper.upsert',
    entityType: 'hamper_config',
    entityId: parsed.data.slug,
    summary: `Saved hamper config "${parsed.data.title}" (${parsed.data.slug})`,
    ip,
  })
}

export async function deleteHamperConfigAdmin(slug: string, ip?: string) {
  requireDb()
  await connectToDatabase()
  await HamperConfigModel.deleteOne({ slug })
  await logAdminAction({
    action: 'hamper.delete',
    entityType: 'hamper_config',
    entityId: slug,
    summary: `Deleted hamper config "${slug}"`,
    ip,
  })
}

export async function getAllCouponsAdmin(): Promise<CouponRecord[]> {
  if (!isDbEnabled()) return []
  await connectToDatabase()
  const docs = await CouponModel.find().select('-__v').sort({ createdAt: -1 }).lean()
  return docs.map((d) => ({
    code: d.code,
    description: d.description ?? '',
    discountType: d.discountType as 'percent' | 'flat',
    discountValue: d.discountValue,
    minOrderAmount: d.minOrderAmount ?? 0,
    ...(typeof d.maxDiscountAmount === 'number' ? { maxDiscountAmount: d.maxDiscountAmount } : {}),
    ...(typeof d.usageLimit === 'number' ? { usageLimit: d.usageLimit } : {}),
    usedCount: d.usedCount ?? 0,
    perCustomerLimit: d.perCustomerLimit ?? 1,
    ...(d.startsAt ? { startsAt: new Date(d.startsAt).toISOString() } : {}),
    ...(d.expiresAt ? { expiresAt: new Date(d.expiresAt).toISOString() } : {}),
    active: Boolean(d.active),
  }))
}

export async function upsertCouponAdmin(raw: unknown, ip?: string) {
  requireDb()
  const parsed = couponAdminSchema.safeParse(raw)
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Invalid coupon', 400, 'VALIDATION_ERROR')
  }
  if (parsed.data.discountType === 'percent' && parsed.data.discountValue > 90) {
    throw new AppError('Percentage discount cannot exceed 90%.', 400, 'VALIDATION_ERROR')
  }

  await connectToDatabase()
  const setFields: Record<string, unknown> = {
    code: parsed.data.code,
    description: parsed.data.description,
    discountType: parsed.data.discountType,
    discountValue: parsed.data.discountValue,
    minOrderAmount: parsed.data.minOrderAmount,
    perCustomerLimit: parsed.data.perCustomerLimit,
    active: parsed.data.active,
  }
  const unsetFields: Record<string, 1> = {}
  if (typeof parsed.data.maxDiscountAmount === 'number' && parsed.data.maxDiscountAmount > 0) {
    setFields.maxDiscountAmount = parsed.data.maxDiscountAmount
  } else {
    unsetFields.maxDiscountAmount = 1
  }
  if (typeof parsed.data.usageLimit === 'number') {
    setFields.usageLimit = parsed.data.usageLimit
  } else {
    unsetFields.usageLimit = 1
  }
  const rawObj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const parseCouponDate = (value: string, endOfDayIst: boolean): Date => {
    const trimmed = value.trim()
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
      ? `${trimmed}${endOfDayIst ? 'T23:59:59.999+05:30' : 'T00:00:00.000+05:30'}`
      : trimmed
    const dt = new Date(iso)
    if (Number.isNaN(dt.getTime())) {
      throw new AppError('Invalid coupon date format.', 400, 'VALIDATION_ERROR')
    }
    return dt
  }
  let parsedStartsAt: Date | undefined
  if (parsed.data.startsAt) {
    parsedStartsAt = parseCouponDate(parsed.data.startsAt, false)
    setFields.startsAt = parsedStartsAt
  } else if ('startsAt' in rawObj && (rawObj.startsAt === '' || rawObj.startsAt === null)) {
    unsetFields.startsAt = 1
  }
  let parsedExpiresAt: Date | undefined
  if (parsed.data.expiresAt) {
    parsedExpiresAt = parseCouponDate(parsed.data.expiresAt, true)
    setFields.expiresAt = parsedExpiresAt
  } else {
    unsetFields.expiresAt = 1
  }
  if (parsedStartsAt && parsedExpiresAt && parsedExpiresAt.getTime() < parsedStartsAt.getTime()) {
    throw new AppError('Expiry date must be on or after the start date.', 400, 'VALIDATION_ERROR')
  }

  await CouponModel.updateOne(
    { code: parsed.data.code },
    {
      $set: setFields,
      ...(Object.keys(unsetFields).length ? { $unset: unsetFields } : {}),
    },
    { upsert: true },
  )

  await logAdminAction({
    action: 'coupon.upsert',
    entityType: 'coupon',
    entityId: parsed.data.code,
    summary: `Saved coupon ${parsed.data.code} (${parsed.data.discountType} ${parsed.data.discountValue})`,
    ip,
  })
}

export async function toggleCouponActiveAdmin(code: string, active: boolean, ip?: string) {
  requireDb()
  await connectToDatabase()
  await CouponModel.updateOne({ code: code.toUpperCase() }, { $set: { active } })
  await logAdminAction({
    action: 'coupon.toggle',
    entityType: 'coupon',
    entityId: code.toUpperCase(),
    summary: `${active ? 'Activated' : 'Paused'} coupon ${code.toUpperCase()}`,
    ip,
  })
}

export async function deleteCouponAdmin(code: string, ip?: string) {
  requireDb()
  await connectToDatabase()
  await CouponModel.deleteOne({ code: code.toUpperCase() })
  await logAdminAction({
    action: 'coupon.delete',
    entityType: 'coupon',
    entityId: code.toUpperCase(),
    summary: `Deleted coupon ${code.toUpperCase()}`,
    ip,
  })
}

export async function getAdminPaymentsList(limit = 100): Promise<PaymentRecord[]> {
  if (!isDbEnabled()) return []
  await connectToDatabase()
  const docs = await PaymentModel.find()
    .select('-__v -rawPayload')
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean()
  return docs.map((d) => ({
    orderNumber: d.orderNumber,
    uid: d.uid,
    provider: 'razorpay',
    razorpayOrderId: d.razorpayOrderId,
    ...(d.razorpayPaymentId ? { razorpayPaymentId: d.razorpayPaymentId } : {}),
    amount: d.amount,
    amountPaise: d.amountPaise,
    currency: d.currency ?? 'INR',
    ...(d.method ? { method: d.method } : {}),
    status: d.status as PaymentStatusRecord,
    refundedAmount: d.refundedAmount ?? 0,
    refundIds: d.refundIds ?? [],
    ...(d.failureCode ? { failureCode: d.failureCode } : {}),
    ...(d.failureReason ? { failureReason: d.failureReason } : {}),
    createdAt: (d.createdAt ? new Date(d.createdAt) : new Date()).toISOString(),
    updatedAt: (d.updatedAt ? new Date(d.updatedAt) : new Date()).toISOString(),
  }))
}

export type AdminCustomerSummary = {
  uid: string
  name: string
  phone: string
  email: string
  addressCount: number
  orderCount: number
  totalSpent: number
  isBlocked: boolean
  createdAt: string
}

export async function getAdminCustomersList(limit = 100): Promise<AdminCustomerSummary[]> {
  if (!isDbEnabled()) return []
  await connectToDatabase()
  const users = await UserModel.find().select('-__v').sort({ createdAt: -1 }).limit(limit).lean()
  const uids = users.map((u) => u.uid)
  const orderAgg = uids.length
    ? await OrderModel.aggregate<{ _id: string; orderCount: number; totalSpent: number }>([
        { $match: { 'customer.uid': { $in: uids } } },
        {
          $group: {
            _id: '$customer.uid',
            orderCount: { $sum: 1 },
            totalSpent: {
              $sum: {
                $cond: [
                  { $eq: ['$paymentStatus', 'paid'] },
                  {
                    $cond: [
                      { $eq: ['$isPartialPaymentOrder', true] },
                      { $add: [{ $ifNull: ['$onlinePaidAmount', 0] }, { $ifNull: ['$offlineCollectedAmount', 0] }] },
                      { $ifNull: ['$totalAmount', '$subtotal'] },
                    ],
                  },
                  0,
                ],
              },
            },
          },
        },
      ])
    : []
  const statsMap = new Map(orderAgg.map((o) => [o._id, o]))

  return users.map((u) => {
    const stat = statsMap.get(u.uid)
    return {
      uid: u.uid,
      name: u.name || '—',
      phone: u.phone || '—',
      email: u.email || u.googleEmail || u.authEmail || '—',
      addressCount: u.addresses?.length ?? 0,
      orderCount: stat?.orderCount ?? 0,
      totalSpent: stat?.totalSpent ?? 0,
      isBlocked: Boolean(u.isBlocked || u.status === 'blocked'),
      createdAt: (u.createdAt ? new Date(u.createdAt) : new Date()).toISOString(),
    }
  })
}

export async function setCustomerBlockedAdmin(uid: string, blocked: boolean, ip?: string) {
  requireDb()
  await connectToDatabase()
  const res = await UserModel.updateOne(
    { uid },
    {
      $set: {
        isBlocked: blocked,
        status: blocked ? 'blocked' : 'active',
      },
      ...(blocked ? { $inc: { tokenVersion: 1, sessionVersion: 1 } } : {}),
    },
  )
  if (res.matchedCount === 0) {
    throw new AppError('Customer account not found.', 404, 'CUSTOMER_NOT_FOUND')
  }
  if (blocked) {
    await revokeCustomerSubject(uid, { deleted: false }).catch(() => null)
  }
  await logAdminAction({
    action: blocked ? 'customer.block' : 'customer.unblock',
    entityType: 'customer',
    entityId: uid,
    summary: `${blocked ? 'Blocked' : 'Unblocked'} customer ${uid}`,
    ip,
  })
}

export async function getAdminReviewsList(statusFilter?: string): Promise<ReviewRecord[]> {
  if (!isDbEnabled()) return []
  await connectToDatabase()
  const filter: { status?: ReviewStatus } =
    statusFilter && ['pending', 'approved', 'rejected'].includes(statusFilter)
      ? { status: statusFilter as ReviewStatus }
      : {}
  const docs = await ReviewModel.find(filter).select('-__v').sort({ createdAt: -1 }).limit(100).lean()
  return docs.map((d) => ({
    id: String(d._id),
    productSlug: d.productSlug,
    uid: d.uid,
    customerName: d.customerName,
    rating: d.rating,
    title: d.title ?? '',
    comment: d.comment,
    images: d.images ?? [],
    verifiedPurchase: Boolean(d.verifiedPurchase),
    status: d.status as ReviewStatus,
    ...(d.adminNote ? { adminNote: d.adminNote } : {}),
    createdAt: (d.createdAt ? new Date(d.createdAt) : new Date()).toISOString(),
  }))
}

export async function deleteReviewAdmin(reviewId: string, ip?: string) {
  requireDb()
  if (!mongoose.isValidObjectId(reviewId)) {
    throw new AppError('Invalid review ID.', 400, 'INVALID_REVIEW_ID')
  }
  await connectToDatabase()
  const expectedCloud = process.env.CLOUDINARY_CLOUD_NAME?.trim() || undefined
  const removed = await ReviewModel.findByIdAndDelete(reviewId).lean()
  if (removed) {
    await recalculateProductRating(removed.productSlug).catch(() => null)
    invalidateCacheTags(['products', `reviews:${removed.productSlug}`])
    const imgIds = Array.isArray(removed.images)
      ? removed.images
          .map((u) => extractCloudinaryPublicId(u, expectedCloud))
          .filter((id): id is string => Boolean(id && id.startsWith('bloom-blossom/reviews/')))
      : []
    if (imgIds.length > 0) {
      await deleteCloudinaryAssets(imgIds).catch(() => null)
    }
    await logAdminAction({
      action: 'review.delete',
      entityType: 'review',
      entityId: reviewId,
      summary: `Deleted review on "${removed.productSlug}"`,
      ip,
    })
  }
}

export async function getAdminEngagementFeed(): Promise<{
  subscribers: NewsletterSubscriberRecord[]
  inquiries: ContactInquiryRecord[]
}> {
  if (!isDbEnabled()) return { subscribers: [], inquiries: [] }
  await connectToDatabase()
  const [subs, inqs] = await Promise.all([
    NewsletterSubscriberModel.find().sort({ createdAt: -1 }).limit(100).lean(),
    ContactInquiryModel.find().sort({ createdAt: -1 }).limit(100).lean(),
  ])
  return {
    subscribers: subs.map((s) => ({
      id: String(s._id),
      contact: s.contact,
      channel: s.channel as 'email' | 'whatsapp',
      ...(s.name ? { name: s.name } : {}),
      status: s.status as 'subscribed' | 'unsubscribed',
      ...(s.source ? { source: s.source } : {}),
      createdAt: (s.createdAt ? new Date(s.createdAt) : new Date()).toISOString(),
    })),
    inquiries: inqs.map((q) => ({
      id: String(q._id),
      name: q.name,
      phone: q.phone,
      ...(q.email ? { email: q.email } : {}),
      message: q.message,
      channel: q.channel as 'web' | 'whatsapp',
      status: q.status as 'new' | 'responded' | 'closed',
      createdAt: (q.createdAt ? new Date(q.createdAt) : new Date()).toISOString(),
    })),
  }
}

export async function saveSiteSettingsAdmin(
  raw: unknown,
  ip?: string,
  actor?: { adminRole?: string; adminId?: string },
): Promise<SiteSettings> {
  requireDb()
  const parsed = siteSettingsUpdateSchema.safeParse(raw)
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Invalid site settings', 400, 'VALIDATION_ERROR')
  }
  await connectToDatabase()
  const previous = await getLiveSiteSettings()
  const { storeModeConfirm, ...settingsPayload } = parsed.data
  const modeChanged = settingsPayload.storeMode !== previous.storeMode

  if (modeChanged && !storeModeConfirm) {
    throw new AppError(
      'Explicit confirmation is required before changing website availability mode.',
      400,
      'CONFIRMATION_REQUIRED',
    )
  }

  await SiteSettingsModel.findOneAndUpdate(
    { key: 'default' },
    {
      $set: {
        key: 'default',
        ...settingsPayload,
        ...(modeChanged
          ? {
              storeModeUpdatedBy: actor?.adminId || 'admin',
              storeModeUpdatedAt: new Date(),
            }
          : {}),
      },
    },
    { upsert: true, returnDocument: 'after' },
  )

  await logAdminAction({
    action: modeChanged ? 'settings.store_mode' : 'settings.update',
    entityType: 'site_settings',
    entityId: 'default',
    actorRole: actor?.adminRole,
    actorId: actor?.adminId,
    summary: modeChanged
      ? `Changed store mode from ${previous.storeMode} to ${settingsPayload.storeMode}${settingsPayload.storeModeReason ? ` (${settingsPayload.storeModeReason})` : ''}`
      : 'Updated business, shipping, and feature settings',
    ip,
  })
  return getLiveSiteSettings()
}

export async function listAdminUsersAdmin(): Promise<AdminUserRecord[]> {
  if (!isDbEnabled()) return []
  await connectToDatabase()
  const docs = await AdminUserModel.find()
    .select('-passwordHash -__v')
    .sort({ createdAt: -1 })
    .lean()
  return docs.map((d) => ({
    id: String(d._id),
    username: d.username,
    displayName: d.displayName,
    role: (d.role as AdminRole) || 'staff',
    active: Boolean(d.active),
    ...(d.lastLoginAt ? { lastLoginAt: new Date(d.lastLoginAt).toISOString() } : {}),
    createdAt: (d.createdAt ? new Date(d.createdAt) : new Date()).toISOString(),
  }))
}

export async function upsertAdminUserAdmin(
  raw: unknown,
  actor?: { adminRole?: string; adminId?: string; ip?: string },
) {
  requireDb()
  const parsed = adminUserCreateSchema.safeParse(raw)
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Invalid admin user payload', 400, 'VALIDATION_ERROR')
  }
  const configuredOwnerUser = process.env.ADMIN_USERNAME?.trim().toLowerCase() || 'admin'
  if (
    parsed.data.username === 'owner' ||
    parsed.data.username === 'admin' ||
    parsed.data.username === configuredOwnerUser
  ) {
    throw new AppError(
      `Username "${parsed.data.username}" is reserved for the primary owner login.`,
      400,
      'RESERVED_USERNAME',
    )
  }
  await connectToDatabase()
  const passwordHash = await bcrypt.hash(parsed.data.password, 12)
  await AdminUserModel.updateOne(
    { username: parsed.data.username },
    {
      $set: {
        username: parsed.data.username,
        displayName: parsed.data.displayName,
        role: parsed.data.role,
        passwordHash,
        active: true,
      },
      $inc: { tokenVersion: 1 },
    },
    { upsert: true },
  )
  await logAdminAction({
    action: 'admin_user.upsert',
    entityType: 'admin_user',
    entityId: parsed.data.username,
    actorRole: actor?.adminRole,
    actorId: actor?.adminId,
    ip: actor?.ip,
    summary: `Configured admin account "${parsed.data.username}" with role ${parsed.data.role}`,
  })
}

export async function toggleAdminUserActiveAdmin(
  username: string,
  active: boolean,
  actor?: { adminRole?: string; adminId?: string; ip?: string },
) {
  requireDb()
  const cleanUsername = username.trim().toLowerCase()
  if (!active && actor?.adminId && actor.adminId.toLowerCase() === cleanUsername) {
    throw new AppError('You cannot disable your own active admin account.', 400, 'SELF_DISABLE_FORBIDDEN')
  }
  await connectToDatabase()
  const res = await AdminUserModel.updateOne(
    { username: cleanUsername },
    { $set: { active }, $inc: { tokenVersion: 1 } },
  )
  if (res.matchedCount === 0) {
    throw new AppError('Admin account not found.', 404, 'ADMIN_NOT_FOUND')
  }
  await logAdminAction({
    action: active ? 'admin_user.enable' : 'admin_user.disable',
    entityType: 'admin_user',
    entityId: username,
    actorRole: actor?.adminRole,
    actorId: actor?.adminId,
    ip: actor?.ip,
    summary: `${active ? 'Enabled' : 'Disabled'} admin user "${username}"`,
  })
}

export async function ensureCategorySlugsExist(slugs: string[]) {
  if (!isDbEnabled() || slugs.length === 0) return
  await connectToDatabase()
  const count = await CategoryModel.countDocuments({ slug: { $in: slugs } })
  if (count === 0) {
    console.warn('[admin] product saved with unrecognized category slugs:', slugs)
  }
}
