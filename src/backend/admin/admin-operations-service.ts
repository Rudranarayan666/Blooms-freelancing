import 'server-only'
import mongoose from 'mongoose'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import {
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
import { getProducts, getCategories } from '@/backend/catalog/catalog-service'
import { toOrder } from '@/backend/orders/order-service'
import { getLiveSiteSettings } from '@/backend/catalog/pricing-service'
import { recalculateProductRating } from '@/backend/customers/engagement-service'
import { deleteCloudinaryAssets, extractCloudinaryPublicId } from '@/backend/media/cloudinary'
import {
  couponAdminSchema,
  hamperConfigAdminSchema,
  quickInventoryUpdateSchema,
  siteSettingsUpdateSchema,
} from '@/backend/validation/schemas'
import type {
  AdminAuditLogRecord,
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

export type AdminDashboardAnalytics = {
  totalProducts: number
  totalCategories: number
  bestSellerCount: number
  totalOrders: number
  paidOrdersCount: number
  pendingOrdersCount: number
  paidRevenue: number
  last30DaysRevenue: number
  averageOrderValue: number
  pendingDispatchCount: number
  pendingReviewsCount: number
  totalCustomers: number
  newsletterCount: number
  lowStockProducts: Product[]
  recentOrders: Order[]
  recentAuditLogs: AdminAuditLogRecord[]
  statusBreakdown: Record<string, number>
}

export async function getAdminDashboardAnalytics(): Promise<AdminDashboardAnalytics> {
  const [products, categories] = await Promise.all([getProducts(), getCategories()])

  if (!isDbEnabled()) {
    return {
      totalProducts: products.length,
      totalCategories: categories.length,
      bestSellerCount: products.filter((p) => p.bestSeller).length,
      totalOrders: 0,
      paidOrdersCount: 0,
      pendingOrdersCount: 0,
      paidRevenue: 0,
      last30DaysRevenue: 0,
      averageOrderValue: 0,
      pendingDispatchCount: 0,
      pendingReviewsCount: 0,
      totalCustomers: 0,
      newsletterCount: 0,
      lowStockProducts: products.filter(
        (p) => p.inStock === false || (p.trackInventory && (p.stockQuantity ?? 0) <= (p.lowStockThreshold ?? 3)),
      ),
      recentOrders: [],
      recentAuditLogs: [],
      statusBreakdown: {},
    }
  }

  await connectToDatabase()
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

  const [
    totalOrders,
    paidStats,
    recent30Stats,
    pendingOrdersCount,
    pendingDispatchCount,
    pendingReviewsCount,
    totalCustomers,
    newsletterCount,
    statusAgg,
    recentOrderDocs,
    recentAuditLogs,
  ] = await Promise.all([
    OrderModel.countDocuments(),
    OrderModel.aggregate<{ revenue: number; count: number }>([
      { $match: { paymentStatus: 'paid', status: { $ne: 'refunded' } } },
      {
        $group: {
          _id: null,
          revenue: { $sum: { $ifNull: ['$totalAmount', '$subtotal'] } },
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
      { $group: { _id: null, revenue: { $sum: { $ifNull: ['$totalAmount', '$subtotal'] } } } },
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
    OrderModel.find().select('-__v').sort({ createdAt: -1 }).limit(8).lean(),
    getRecentAuditLogs(10),
  ])

  const paidRevenue = paidStats[0]?.revenue ?? 0
  const paidOrdersCount = paidStats[0]?.count ?? 0
  const last30DaysRevenue = recent30Stats[0]?.revenue ?? 0
  const averageOrderValue = paidOrdersCount > 0 ? Math.round(paidRevenue / paidOrdersCount) : 0
  const statusBreakdown = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]))

  const lowStockProducts = products.filter(
    (p) =>
      p.inStock === false ||
      (Boolean(p.trackInventory) && (p.stockQuantity ?? 0) <= (p.lowStockThreshold ?? 3)),
  )

  return {
    totalProducts: products.length,
    totalCategories: categories.length,
    bestSellerCount: products.filter((p) => p.bestSeller).length,
    totalOrders,
    paidOrdersCount,
    pendingOrdersCount,
    paidRevenue,
    last30DaysRevenue,
    averageOrderValue,
    pendingDispatchCount,
    pendingReviewsCount,
    totalCustomers,
    newsletterCount,
    lowStockProducts,
    recentOrders: recentOrderDocs.map((d) => toOrder(d as unknown as Parameters<typeof toOrder>[0])),
    recentAuditLogs,
    statusBreakdown,
  }
}

export async function quickUpdateProductInventoryAndPricing(raw: unknown, ip?: string) {
  requireDb()
  const parsed = quickInventoryUpdateSchema.safeParse(raw)
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Invalid inventory update', 400, 'VALIDATION_ERROR')
  }

  await connectToDatabase()
  const { slug, price, originalPrice, stockQuantity, lowStockThreshold, trackInventory, inStock } =
    parsed.data

  const setFields: Record<string, unknown> = {
    price,
    stockQuantity,
    lowStockThreshold,
    trackInventory,
    inStock: trackInventory && stockQuantity === 0 ? false : inStock,
  }
  if (typeof originalPrice === 'number' && originalPrice > 0) {
    setFields.originalPrice = originalPrice
  }

  const updated = await ProductModel.findOneAndUpdate(
    { slug },
    {
      $set: setFields,
      ...(typeof originalPrice !== 'number' || originalPrice <= 0
        ? { $unset: { originalPrice: 1 } }
        : {}),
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
    summary: `Updated "${slug}": ₹${price}, stock=${stockQuantity}, tracked=${trackInventory}, inStock=${setFields.inStock}`,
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
  if (typeof parsed.data.maxDiscountAmount === 'number') {
    setFields.maxDiscountAmount = parsed.data.maxDiscountAmount
  } else {
    unsetFields.maxDiscountAmount = 1
  }
  if (typeof parsed.data.usageLimit === 'number') {
    setFields.usageLimit = parsed.data.usageLimit
  } else {
    unsetFields.usageLimit = 1
  }
  if (parsed.data.startsAt) setFields.startsAt = new Date(parsed.data.startsAt)
  else unsetFields.startsAt = 1
  if (parsed.data.expiresAt) setFields.expiresAt = new Date(parsed.data.expiresAt)
  else unsetFields.expiresAt = 1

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
                  { $ifNull: ['$totalAmount', '$subtotal'] },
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
      email: u.email || '—',
      addressCount: u.addresses?.length ?? 0,
      orderCount: stat?.orderCount ?? 0,
      totalSpent: stat?.totalSpent ?? 0,
      isBlocked: Boolean(u.isBlocked),
      createdAt: (u.createdAt ? new Date(u.createdAt) : new Date()).toISOString(),
    }
  })
}

export async function setCustomerBlockedAdmin(uid: string, blocked: boolean, ip?: string) {
  requireDb()
  await connectToDatabase()
  await UserModel.updateOne({ uid }, { $set: { isBlocked: blocked } })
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

export async function saveSiteSettingsAdmin(raw: unknown, ip?: string): Promise<SiteSettings> {
  requireDb()
  const parsed = siteSettingsUpdateSchema.safeParse(raw)
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Invalid site settings', 400, 'VALIDATION_ERROR')
  }
  await connectToDatabase()
  await SiteSettingsModel.findOneAndUpdate(
    { key: 'default' },
    { $set: { key: 'default', ...parsed.data } },
    { upsert: true, returnDocument: 'after' },
  )
  await logAdminAction({
    action: 'settings.update',
    entityType: 'site_settings',
    entityId: 'default',
    summary: 'Updated business & shipping settings',
    ip,
  })
  return getLiveSiteSettings()
}

export async function ensureCategorySlugsExist(slugs: string[]) {
  if (!isDbEnabled() || slugs.length === 0) return
  await connectToDatabase()
  const count = await CategoryModel.countDocuments({ slug: { $in: slugs } })
  if (count === 0) {
    console.warn('[admin] product saved with unrecognized category slugs:', slugs)
  }
}
