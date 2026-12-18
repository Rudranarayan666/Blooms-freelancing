import { connectToDatabase } from '@/backend/database/mongodb'
import {
  CartModel,
  ContactInquiryModel,
  NewsletterSubscriberModel,
  OrderModel,
  PaymentModel,
  ReviewModel,
  UserModel,
  WishlistModel,
} from '@/backend/database/models'
import { isDbEnabled } from '@/backend/config/env'
import {
  canTransitionOrderStatus,
  ORDER_STATUSES,
  type Order,
  type OrderItem,
  type OrderStatus,
} from '@/shared/types/order'
import type { SavedAddress } from '@/shared/types/commerce'
import {
  extractOrderStockItems,
  releaseStockBatch,
  withOptionalTransaction,
} from '@/backend/catalog/inventory-service'
import { AppError } from '@/backend/http/api-response'
import { releaseCouponUsage } from '@/backend/catalog/pricing-service'
import { revokeCustomerSubject } from '@/backend/auth/customer-auth'
import { randomUUID } from 'crypto'

export type { Order, OrderItem, OrderStatus, SavedAddress }
export { ORDER_STATUSES }

type RawOrderDoc = {
  orderNumber: string
  items?: OrderItem[]
  subtotal: number
  discountAmount?: number
  shippingFee?: number
  partialPaymentFee?: number
  totalAmount?: number
  couponCode?: string
  currency?: string
  customer?: Order['customer']
  paymentMethod?: string
  paymentStatus?: Order['paymentStatus']
  paymentLedgerStatus?: Order['paymentLedgerStatus']
  isPartialPaymentOrder?: boolean
  onlineAdvanceExpected?: number
  onlinePaidAmount?: number
  offlineCollectedAmount?: number
  outstandingBalance?: number
  collectionEntries?: Array<{
    id: string
    source: 'razorpay' | 'manual-offline'
    method: string
    amount: number
    referenceNumber?: string
    note?: string
    collectedBy: string
    collectedAt?: Date | string
  }>
  razorpayOrderId?: string
  razorpayPaymentId?: string
  paidAt?: Date | string
  inventoryReserved?: boolean
  refundRequired?: boolean
  shippingZone?: Order['shippingZone']
  personalisation?: Order['personalisation']
  substitutionPreference?: Order['substitutionPreference']
  substitutionRecord?: {
    requested?: boolean
    note?: string
    customerApproved?: boolean
    updatedAt?: Date | string
  }
  dispatchApproved?: boolean
  dispatchApprovedAt?: Date | string
  shipmentStatus?: Order['shipmentStatus']
  awbCode?: string
  courierName?: string
  trackingUrl?: string
  statusHistory?: Array<{
    status: OrderStatus
    note?: string
    updatedBy: string
    updatedAt?: Date | string
  }>
  status?: OrderStatus
  createdAt?: Date | string
}

export function toOrder(doc: RawOrderDoc): Order {
  const totalAmount =
    typeof doc.totalAmount === 'number'
      ? doc.totalAmount
      : Math.max(0, doc.subtotal - (doc.discountAmount ?? 0) + (doc.shippingFee ?? 0))

  const onlinePaidAmount =
    typeof doc.onlinePaidAmount === 'number'
      ? doc.onlinePaidAmount
      : doc.paymentStatus === 'paid' && !doc.isPartialPaymentOrder
        ? totalAmount
        : 0
  const offlineCollectedAmount =
    typeof doc.offlineCollectedAmount === 'number' ? doc.offlineCollectedAmount : 0
  const totalCollected = onlinePaidAmount + offlineCollectedAmount
  const outstandingBalance =
    typeof doc.outstandingBalance === 'number'
      ? doc.outstandingBalance
      : Math.max(0, totalAmount - totalCollected)
  const paymentLedgerStatus =
    doc.paymentLedgerStatus ??
    (doc.paymentStatus === 'paid' && !doc.isPartialPaymentOrder
      ? 'PAID'
      : totalCollected >= totalAmount && totalAmount > 0
        ? 'PAID'
        : totalCollected > 0
          ? 'PARTIALLY_PAID'
          : 'UNPAID')

  return {
    orderNumber: doc.orderNumber,
    items: (doc.items ?? []).map((it) => ({
      slug: it.slug,
      name: it.name,
      price: it.price,
      ...(typeof it.originalPrice === 'number' ? { originalPrice: it.originalPrice } : {}),
      quantity: it.quantity,
      ...(it.image ? { image: it.image } : {}),
      ...(it.itemType ? { itemType: it.itemType } : {}),
      ...(it.hamperDetails ? { hamperDetails: it.hamperDetails } : {}),
      ...(it.personalisation ? { personalisation: it.personalisation } : {}),
      ...(it.substitutionPreference ? { substitutionPreference: it.substitutionPreference } : {}),
      ...(typeof it.partialPaymentAllowed === 'boolean'
        ? { partialPaymentAllowed: it.partialPaymentAllowed }
        : {}),
      ...(typeof it.minAdvancePercent === 'number'
        ? { minAdvancePercent: it.minAdvancePercent }
        : {}),
    })),
    subtotal: doc.subtotal,
    discountAmount: doc.discountAmount ?? 0,
    shippingFee: doc.shippingFee ?? 0,
    ...(typeof doc.partialPaymentFee === 'number'
      ? { partialPaymentFee: doc.partialPaymentFee }
      : {}),
    totalAmount,
    ...(doc.couponCode ? { couponCode: doc.couponCode } : {}),
    currency: doc.currency ?? 'INR',
    customer: doc.customer ?? {},
    paymentMethod: doc.paymentMethod === 'razorpay' ? 'razorpay' : 'prepaid-whatsapp',
    paymentStatus: doc.paymentStatus ?? 'pending',
    paymentLedgerStatus,
    isPartialPaymentOrder: Boolean(doc.isPartialPaymentOrder),
    ...(typeof doc.onlineAdvanceExpected === 'number'
      ? { onlineAdvanceExpected: doc.onlineAdvanceExpected }
      : {}),
    onlinePaidAmount,
    offlineCollectedAmount,
    outstandingBalance,
    ...(doc.collectionEntries?.length
      ? {
          collectionEntries: doc.collectionEntries.map((entry) => ({
            id: entry.id,
            source: entry.source,
            method: entry.method,
            amount: entry.amount,
            ...(entry.referenceNumber ? { referenceNumber: entry.referenceNumber } : {}),
            ...(entry.note ? { note: entry.note } : {}),
            collectedBy: entry.collectedBy,
            collectedAt: (entry.collectedAt
              ? new Date(entry.collectedAt)
              : new Date()
            ).toISOString(),
          })),
        }
      : {}),
    ...(doc.razorpayOrderId ? { razorpayOrderId: doc.razorpayOrderId } : {}),
    ...(doc.razorpayPaymentId ? { razorpayPaymentId: doc.razorpayPaymentId } : {}),
    ...(doc.paidAt ? { paidAt: new Date(doc.paidAt).toISOString() } : {}),
    ...(typeof doc.inventoryReserved === 'boolean'
      ? { inventoryReserved: doc.inventoryReserved }
      : {}),
    ...(doc.shippingZone ? { shippingZone: doc.shippingZone } : {}),
    ...(doc.personalisation ? { personalisation: doc.personalisation } : {}),
    ...(doc.substitutionPreference ? { substitutionPreference: doc.substitutionPreference } : {}),
    ...(doc.substitutionRecord
      ? {
          substitutionRecord: {
            requested: Boolean(doc.substitutionRecord.requested),
            ...(doc.substitutionRecord.note ? { note: doc.substitutionRecord.note } : {}),
            ...(typeof doc.substitutionRecord.customerApproved === 'boolean'
              ? { customerApproved: doc.substitutionRecord.customerApproved }
              : {}),
            ...(doc.substitutionRecord.updatedAt
              ? { updatedAt: new Date(doc.substitutionRecord.updatedAt).toISOString() }
              : {}),
          },
        }
      : {}),
    dispatchApproved: Boolean(doc.dispatchApproved),
    refundRequired: Boolean(doc.refundRequired),
    ...(doc.dispatchApprovedAt
      ? { dispatchApprovedAt: new Date(doc.dispatchApprovedAt).toISOString() }
      : {}),
    shipmentStatus: doc.shipmentStatus ?? 'not-created',
    ...(doc.awbCode ? { awbCode: doc.awbCode } : {}),
    ...(doc.courierName ? { courierName: doc.courierName } : {}),
    ...(doc.trackingUrl ? { trackingUrl: doc.trackingUrl } : {}),
    ...(doc.statusHistory?.length
      ? {
          statusHistory: doc.statusHistory.map((h) => ({
            status: h.status,
            ...(h.note ? { note: h.note } : {}),
            updatedBy: h.updatedBy,
            updatedAt: (h.updatedAt ? new Date(h.updatedAt) : new Date()).toISOString(),
          })),
        }
      : {}),
    status: doc.status ?? 'pending',
    createdAt: (doc.createdAt ? new Date(doc.createdAt) : new Date()).toISOString(),
  }
}

export async function getSavedAddresses(uid: string): Promise<SavedAddress[]> {
  if (!isDbEnabled()) return []
  try {
    await connectToDatabase()
    const user = await UserModel.findOne({ uid }).select('addresses').lean()
    const raw = (user?.addresses ?? []) as Array<{
      _id?: unknown
      label?: string | null
      recipientName?: string | null
      recipientPhone?: string | null
      address?: string | null
      addressLine2?: string | null
      landmark?: string | null
      city?: string | null
      state?: string | null
      pincode?: string | null
      deliveryInstructions?: string | null
      isDefault?: boolean | null
    }>
    return raw
      .filter((a) => a.address && a.city && a.pincode)
      .map((a) => ({
        ...(a._id ? { id: String(a._id) } : {}),
        label: a.label || 'Saved Address',
        ...(a.recipientName ? { recipientName: a.recipientName } : {}),
        ...(a.recipientPhone ? { recipientPhone: a.recipientPhone } : {}),
        address: String(a.address),
        ...(a.addressLine2 ? { addressLine2: a.addressLine2 } : {}),
        ...(a.landmark ? { landmark: a.landmark } : {}),
        city: String(a.city),
        ...(a.state ? { state: a.state } : {}),
        pincode: String(a.pincode),
        ...(a.deliveryInstructions ? { deliveryInstructions: a.deliveryInstructions } : {}),
        isDefault: Boolean(a.isDefault),
      }))
  } catch (error) {
    console.error('[orders] getSavedAddresses error:', error)
    return []
  }
}

export async function upsertCustomerAddress(
  uid: string,
  phone: string | null | undefined,
  name: string,
  addr: SavedAddress,
) {
  if (!isDbEnabled()) return
  try {
    await connectToDatabase()
    const existing = await UserModel.findOne({ uid })
    const normalized = {
      label: addr.label || 'Delivery Address',
      recipientName: addr.recipientName?.trim() || name.trim(),
      recipientPhone: addr.recipientPhone?.trim() || phone || '',
      address: addr.address.trim(),
      addressLine2: addr.addressLine2?.trim() || '',
      landmark: addr.landmark?.trim() || '',
      city: addr.city.trim(),
      state: addr.state?.trim() || '',
      pincode: addr.pincode.trim(),
      deliveryInstructions: addr.deliveryInstructions?.trim() || '',
      isDefault: Boolean(addr.isDefault),
    }
    if (!existing) {
      await UserModel.create({
        uid,
        ...(phone ? { phone } : {}),
        name: name.trim(),
        addresses: [{ ...normalized, isDefault: true }],
      })
      return
    }

    const current = (existing.addresses ?? []) as Array<{
      label?: string
      address?: string
      city?: string
      pincode?: string
      isDefault?: boolean
    }>
    const alreadySaved = current.some(
      (a) =>
        a.address?.toLowerCase() === normalized.address.toLowerCase() &&
        a.pincode === normalized.pincode,
    )
    if (!alreadySaved) {
      const updated = [normalized, ...current].slice(0, 5)
      existing.set('addresses', updated)
    }
    if (name.trim() && !existing.name) {
      existing.name = name.trim()
    }
    await existing.save()
  } catch (error) {
    console.error('[orders] upsertCustomerAddress error:', error)
  }
}

export function generateOrderNumber() {
  const rand = Math.floor(1000 + Math.random() * 9000)
  return `BB${Date.now().toString().slice(-6)}${rand}`
}

export async function createOrder(
  order: Omit<Order, 'orderNumber' | 'status' | 'createdAt'>,
) {
  const orderNumber = generateOrderNumber()
  const totalAmount =
    typeof order.totalAmount === 'number'
      ? order.totalAmount
      : Math.max(0, order.subtotal - (order.discountAmount ?? 0) + (order.shippingFee ?? 0))

  if (!isDbEnabled()) {
    return {
      ...order,
      totalAmount,
      orderNumber,
      status: 'pending' as OrderStatus,
      createdAt: new Date().toISOString(),
    }
  }
  await connectToDatabase()
  const doc = new OrderModel({
    ...order,
    totalAmount,
    orderNumber,
    status: 'pending',
    statusHistory: [{ status: 'pending', note: 'Order created', updatedBy: 'system' }],
  })
  const created = await doc.save()
  return toOrder(created.toObject() as unknown as RawOrderDoc)
}

export async function getOrderCount(): Promise<number> {
  if (!isDbEnabled()) return 0
  try {
    await connectToDatabase()
    return await OrderModel.countDocuments()
  } catch (error) {
    console.error('[orders] getOrderCount error:', error)
    return 0
  }
}

export async function getOrders(): Promise<Order[]> {
  if (!isDbEnabled()) return []
  try {
    await connectToDatabase()
    const docs = await OrderModel.find()
      .select('-__v')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean<RawOrderDoc[]>()
    return docs.map(toOrder)
  } catch (error) {
    console.error('[orders] getOrders error:', error)
    return []
  }
}

export async function getOrdersPaginated(params: {
  page?: number
  limit?: number
  status?: string
  paymentStatus?: string
  search?: string
} = {}): Promise<{ orders: Order[]; total: number; page: number; totalPages: number }> {
  if (!isDbEnabled()) return { orders: [], total: 0, page: 1, totalPages: 1 }
  await connectToDatabase()

  const page = Math.max(1, params.page ?? 1)
  const limit = Math.min(100, Math.max(1, params.limit ?? 20))
  const filter: Record<string, unknown> = {}

  if (params.status && ORDER_STATUSES.includes(params.status as OrderStatus)) {
    filter.status = params.status
  }
  if (params.paymentStatus) {
    filter.paymentStatus = params.paymentStatus
  }
  if (params.search?.trim()) {
    const escaped = params.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const rx = new RegExp(escaped, 'i')
    filter.$or = [
      { orderNumber: rx },
      { 'customer.name': rx },
      { 'customer.phone': rx },
      { awbCode: rx },
    ]
  }

  const [docs, total] = await Promise.all([
    OrderModel.find(filter)
      .select('-__v')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<RawOrderDoc[]>(),
    OrderModel.countDocuments(filter),
  ])

  return {
    orders: docs.map(toOrder),
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  }
}

function buildCustomerOrderOwnerFilter(uid: string, phone?: string | null): Record<string, unknown> {
  if (!phone) return { 'customer.uid': uid }
  return {
    $or: [
      { 'customer.uid': uid },
      { 'customer.phone': phone, 'customer.uid': { $in: [null, ''] } },
      { 'customer.phone': phone, 'customer.uid': { $exists: false } },
    ],
  }
}

export async function getOrdersByCustomer(uid: string, phone?: string | null): Promise<Order[]> {
  if (!isDbEnabled()) return []
  try {
    await connectToDatabase()
    const query = buildCustomerOrderOwnerFilter(uid, phone)
    const docs = await OrderModel.find(query)
      .select('-__v')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean<RawOrderDoc[]>()
    return docs.map(toOrder)
  } catch (error) {
    console.error('[orders] getOrdersByCustomer error:', error)
    return []
  }
}

export async function getOrderByNumber(orderNumber: string): Promise<Order | null> {
  if (!isDbEnabled()) return null
  try {
    await connectToDatabase()
    const doc = await OrderModel.findOne({ orderNumber }).select('-__v').lean<RawOrderDoc>()
    return doc ? toOrder(doc) : null
  } catch (error) {
    console.error('[orders] getOrderByNumber error:', error)
    return null
  }
}

export async function getOrderByNumberForCustomer(
  orderNumber: string,
  uid: string,
  phone?: string | null,
): Promise<Order | null> {
  if (!isDbEnabled()) return null
  await connectToDatabase()
  const ownerFilter = buildCustomerOrderOwnerFilter(uid, phone)
  const doc = await OrderModel.findOne({ orderNumber, ...ownerFilter })
    .select('-__v')
    .lean<RawOrderDoc>()
  return doc ? toOrder(doc) : null
}

export async function updateOrderStatusChecked(
  orderNumber: string,
  nextStatus: OrderStatus,
  updatedBy: string,
  note = '',
): Promise<Order> {
  if (!isDbEnabled()) {
    throw new AppError('Database not connected', 503, 'DB_DISABLED')
  }

  return withOptionalTransaction(async (session) => {
    const order = await OrderModel.findOne({ orderNumber }, null, session ? { session } : undefined)
    if (!order) {
      throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND')
    }

    const current = (order.status ?? 'pending') as OrderStatus
    if (!canTransitionOrderStatus(current, nextStatus)) {
      throw new AppError(
        `Cannot transition order from "${current}" to "${nextStatus}".`,
        409,
        'INVALID_STATUS_TRANSITION',
      )
    }
    if (
      order.paymentStatus !== 'paid' &&
      ['preparing', 'ready-for-dispatch', 'out-for-delivery', 'delivered'].includes(nextStatus)
    ) {
      throw new AppError(
        `Unpaid orders cannot be moved to "${nextStatus}". Confirm payment first.`,
        409,
        'PAYMENT_REQUIRED',
      )
    }
    if (nextStatus === 'refunded' && order.paymentStatus !== 'refunded') {
      throw new AppError(
        'Issue a Razorpay refund before marking order status as refunded.',
        409,
        'REFUND_REQUIRED',
      )
    }

    if (nextStatus === 'cancelled' && order.inventoryReserved) {
      const claimed = await OrderModel.findOneAndUpdate(
        { orderNumber, inventoryReserved: true },
        { $set: { inventoryReserved: false } },
        session ? { session } : undefined,
      ).lean()
      if (claimed) {
        const hasExact = Array.isArray(order.reservedItems) && order.reservedItems.length > 0
        const releaseItems = hasExact
          ? order.reservedItems.map((it) => ({ slug: it.slug, quantity: it.quantity }))
          : extractOrderStockItems(order.items ?? [])
        await releaseStockBatch(releaseItems, session, hasExact)
        order.inventoryReserved = false
      }
    }
    let couponToRelease: string | null = null
    if (nextStatus === 'cancelled' && order.couponCode && order.couponReserved) {
      const couponClaim = await OrderModel.findOneAndUpdate(
        { orderNumber, couponReserved: true },
        { $set: { couponReserved: false } },
        session ? { session } : undefined,
      ).lean()
      if (couponClaim) {
        couponToRelease = order.couponCode
        order.couponReserved = false
      }
    }

    let cancelNote = note || `Status changed from ${current} to ${nextStatus}`
    if (
      nextStatus === 'cancelled' &&
      (order.paymentStatus === 'paid' || (order.onlinePaidAmount ?? 0) > 0)
    ) {
      order.refundRequired = true
      cancelNote = `${cancelNote} — paid order cancelled, manual refund review required`
    }

    order.status = nextStatus
    order.statusHistory.push({
      status: nextStatus,
      note: cancelNote,
      updatedBy,
      updatedAt: new Date(),
    })

    await order.save(session ? { session } : undefined)
    if (couponToRelease) {
      await releaseCouponUsage(couponToRelease).catch(() => null)
    }
    return toOrder(order.toObject() as unknown as RawOrderDoc)
  })
}

export async function updateCustomerProfileAndAddresses(
  uid: string,
  phone: string | null | undefined,
  name: string,
  addresses: SavedAddress[],
) {
  if (!isDbEnabled()) return
  await connectToDatabase()
  const cleanAddresses = addresses
    .filter((a) => a.address.trim() && a.city.trim() && /^\d{6}$/.test(a.pincode.trim()))
    .slice(0, 5)
    .map((a, idx) => ({
      label: (a.label || 'Delivery Address').trim().slice(0, 40),
      recipientName: (a.recipientName || name || '').trim().slice(0, 100),
      recipientPhone: (a.recipientPhone || phone || '').trim().slice(0, 20),
      address: a.address.trim().slice(0, 400),
      addressLine2: (a.addressLine2 || '').trim().slice(0, 200),
      landmark: (a.landmark || '').trim().slice(0, 160),
      city: a.city.trim().slice(0, 80),
      state: (a.state || '').trim().slice(0, 80),
      pincode: a.pincode.trim(),
      deliveryInstructions: (a.deliveryInstructions || '').trim().slice(0, 300),
      isDefault: Boolean(a.isDefault) || idx === 0,
    }))

  const updated = await UserModel.findOneAndUpdate(
    { uid },
    {
      $set: {
        name: name.trim().slice(0, 100),
        addresses: cleanAddresses,
        ...(name.trim() && cleanAddresses.length > 0 ? { isProfileComplete: true } : {}),
      },
    },
  )
  if (!updated) {
    throw new AppError('Account not found.', 404, 'ACCOUNT_NOT_FOUND')
  }
}

/**
 * Deletes customer profile, cart, wishlist, and anonymizes PII on order/payment/review records
 * while revoking all active customer sessions and preserving studio accounting totals.
 */
export async function deleteCustomerAccountAndData(
  uid: string,
  phone?: string | null,
): Promise<{ deletedProfile: boolean; anonymizedOrders: number }> {
  if (!isDbEnabled()) {
    throw new AppError('Database not configured.', 503, 'DB_DISABLED')
  }
  await connectToDatabase()
  const existingUser = await UserModel.findOne({ uid })
    .select('email authEmail googleEmail')
    .lean<{ email?: string; authEmail?: string; googleEmail?: string }>()
  await revokeCustomerSubject(uid, { deleted: true })

  const [userDel] = await Promise.all([
    UserModel.deleteOne({ uid }),
    CartModel.deleteMany({ uid }),
    WishlistModel.deleteMany({ uid }),
    ReviewModel.updateMany(
      { uid },
      { $set: { uid: `deleted:${randomUUID()}`, customerName: 'Former Customer' } },
    ),
  ])

  const cleanDigits = (phone || '').replace(/\D/g, '').slice(-10)
  const phoneVariants: string[] = (
    cleanDigits.length === 10
      ? [phone, cleanDigits, `+91${cleanDigits}`, `91${cleanDigits}`]
      : phone
        ? [phone]
        : []
  ).filter((v): v is string => Boolean(v))
  const emailVariants = Array.from(
    new Set(
      [existingUser?.email, existingUser?.authEmail, existingUser?.googleEmail]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim().toLowerCase()),
    ),
  )
  const subscriberContacts: string[] = [...phoneVariants, ...emailVariants]
  if (subscriberContacts.length > 0) {
    await NewsletterSubscriberModel.deleteMany({ contact: { $in: subscriberContacts } })
  }
  const orderFilter = phoneVariants.length
    ? {
        $or: [
          { 'customer.uid': uid },
          { 'customer.phone': { $in: phoneVariants }, 'customer.uid': { $in: [null, ''] } },
          { 'customer.phone': { $in: phoneVariants }, 'customer.uid': { $exists: false } },
        ],
      }
    : { 'customer.uid': uid }

  const inquiryClauses: Record<string, unknown>[] = []
  if (phoneVariants.length > 0) inquiryClauses.push({ phone: { $in: phoneVariants } })
  if (emailVariants.length > 0) inquiryClauses.push({ email: { $in: emailVariants } })

  const [orderUpdate] = await Promise.all([
    OrderModel.updateMany(orderFilter, {
      $set: {
        'customer.uid': null,
        'customer.name': 'Deleted Customer',
        'customer.phone': 'deleted',
        'customer.address': 'Removed by user request',
        'customer.addressLine2': '',
        'customer.landmark': '',
        'customer.city': '',
        'customer.state': '',
        'customer.pincode': '000000',
        'customer.deliveryInstructions': '',
        'customer.notes': '',
        'personalisation.giftNote': '',
        'personalisation.recipientName': '',
        'personalisation.senderName': '',
        'items.$[].personalisation.giftNote': '',
        'items.$[].personalisation.recipientName': '',
        'items.$[].personalisation.senderName': '',
      },
      $unset: { idempotencyKey: 1 },
    }),
    PaymentModel.updateMany(
      { uid },
      { $set: { uid: null, rawPayload: null } },
    ),
    inquiryClauses.length > 0
      ? ContactInquiryModel.updateMany(
          { $or: inquiryClauses },
          {
            $set: {
              name: 'Deleted Customer',
              phone: 'deleted',
              email: '',
              message: '[Removed by user request]',
            },
          },
        )
      : Promise.resolve(),
  ])

  return {
    deletedProfile: userDel.deletedCount > 0,
    anonymizedOrders: orderUpdate.modifiedCount ?? 0,
  }
}
