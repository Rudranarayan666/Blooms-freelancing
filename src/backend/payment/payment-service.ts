import { createHash, randomUUID } from 'crypto'
import {
  getPrepaidOrderExpiryMs,
  isDbEnabled,
  isProduction,
  isRazorpayEnabled,
} from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { OrderModel, PaymentModel, UserModel, WebhookEventModel } from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'
import {
  clearCustomerCart,
  priceCartItems,
} from '@/backend/orders/cart-wishlist-service'
import {
  extractOrderStockItems,
  releaseStockBatch,
  reserveStockBatch,
  withOptionalTransaction,
} from '@/backend/catalog/inventory-service'
import {
  generateOrderNumber,
  toOrder,
  upsertCustomerAddress,
} from '@/backend/orders/order-service'
import { incrementCouponUsage, releaseCouponUsage, assertStoreAcceptsNewOrders, getLiveSiteSettings } from '@/backend/catalog/pricing-service'
import { deriveLedgerStatus } from '@/backend/payment/partial-payment'
import { offlineBalanceReceiptSchema, refundRequestSchema } from '@/backend/validation/schemas'
import { logAdminAction } from '@/backend/admin/audit-service'
import {
  createRazorpayOrder,
  ensureRazorpayPaymentCaptured,
  fetchRazorpayOrderPayments,
  fetchRazorpayPayment,
  fetchRazorpayPaymentRefunds,
  getRazorpayKeyId,
  refundRazorpayPayment,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  type RazorpayRefundResponse,
} from '@/backend/payment/razorpay'
import type { CartSyncItem } from '@/shared/types/commerce'
import type {
  Order,
  OrderPersonalisation,
  OrderStatus,
  PaymentMethod,
  SubstitutionPreference,
} from '@/shared/types/order'

export type CheckoutResult = {
  orderNumber: string
  order: Order
  razorpay: {
    keyId: string
    orderId: string
    amountPaise: number
    currency: 'INR'
  } | null
}

function requireDbEnabled() {
  if (!isDbEnabled()) {
    throw new AppError('Database is not connected.', 503, 'DB_DISABLED')
  }
}

async function assertCustomerEligibleForCheckout(uid: string) {
  if (!isDbEnabled()) return
  await connectToDatabase()
  const customer = await UserModel.findOne({ uid })
    .select('isBlocked status phoneVerified isProfileComplete')
    .lean<{
      isBlocked?: boolean
      status?: string
      phoneVerified?: boolean
      isProfileComplete?: boolean
    }>()
  if (customer?.isBlocked || customer?.status === 'blocked' || customer?.status === 'deleted') {
    throw new AppError(
      'Your account is currently restricted. Please contact studio support.',
      403,
      'ACCOUNT_BLOCKED',
    )
  }
  if (customer && customer.phoneVerified === false) {
    throw new AppError(
      'Please verify your mobile number via OTP before placing an order.',
      403,
      'PHONE_NOT_VERIFIED',
    )
  }
  if (customer && customer.isProfileComplete === false) {
    throw new AppError(
      'Please complete your profile details before placing an order.',
      403,
      'PROFILE_INCOMPLETE',
    )
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (error as { code?: number } | null)?.code === 11000
}

/**
 * Resolves a duplicate checkout that lost the idempotency-key race.
 * Returns the order created by the winning request, with a payable Razorpay
 * order attached when the order is still unpaid.
 */
async function resolveDuplicateIdempotentCheckout(params: {
  uid: string
  idempotencyKey: string
  razorpayConfigured: boolean
}): Promise<CheckoutResult> {
  await connectToDatabase()
  const existing = await OrderModel.findOne({
    'customer.uid': params.uid,
    idempotencyKey: params.idempotencyKey,
  })
    .select('-__v')
    .lean()

  if (!existing) {
    throw new AppError(
      'A duplicate checkout request was detected. Please try again.',
      409,
      'DUPLICATE_CHECKOUT',
    )
  }

  const mapped = toOrder(existing as unknown as Parameters<typeof toOrder>[0])

  if (mapped.paymentMethod === 'razorpay' && params.razorpayConfigured) {
    try {
      const rzp = await createRazorpayOrderForExistingOrder({
        orderNumber: mapped.orderNumber,
        uid: params.uid,
      })
      return {
        orderNumber: mapped.orderNumber,
        order: { ...mapped, razorpayOrderId: rzp.orderId },
        razorpay: {
          keyId: rzp.keyId,
          orderId: rzp.orderId,
          amountPaise: rzp.amountPaise,
          currency: 'INR',
        },
      }
    } catch (error) {
      console.warn('[payments] duplicate checkout could not attach a payment order:', error)
      // Never let the client fall back to the prepaid flow for an unpaid
      // Razorpay order; that would show the wrong confirmation screen.
      if (mapped.paymentStatus !== 'paid') {
        throw new AppError(
          'This order can no longer be paid online. Please place a fresh order.',
          409,
          'ORDER_NOT_PAYABLE',
        )
      }
    }
  }

  return { orderNumber: mapped.orderNumber, order: mapped, razorpay: null }
}

export async function createPrepaidOrderAndMaybeRazorpay(params: {
  uid: string
  phone: string | null
  items: CartSyncItem[]
  customer: {
    name: string
    address: string
    addressLine2?: string
    landmark?: string
    city: string
    state?: string
    pincode: string
    deliveryInstructions?: string
    notes?: string
  }
  couponCode?: string
  idempotencyKey?: string
  personalisation?: OrderPersonalisation
  substitutionPreference?: SubstitutionPreference
  requestedOnlineAmount?: number
  paymentChoice?: 'full' | 'partial'
  requestedPaymentMethod?: string
}): Promise<CheckoutResult> {
  if (isProduction() && !isDbEnabled()) {
    throw new AppError('Order service unavailable', 503, 'DB_DISABLED')
  }

  const liveSettings = await getLiveSiteSettings()
  assertStoreAcceptsNewOrders(liveSettings)

  await assertCustomerEligibleForCheckout(params.uid)

  const razorpayConfigured = isRazorpayEnabled()
  if (params.requestedPaymentMethod === 'razorpay' && !razorpayConfigured) {
    throw new AppError('Razorpay payments are not configured yet.', 503, 'RAZORPAY_NOT_CONFIGURED')
  }
  if (
    params.requestedPaymentMethod === 'prepaid-whatsapp' &&
    razorpayConfigured &&
    process.env.ALLOW_WHATSAPP_PREPAID !== 'true'
  ) {
    throw new AppError(
      'Online prepaid checkout is required while Razorpay is active.',
      400,
      'PREPAID_WHATSAPP_DISABLED',
    )
  }

  const paymentMethod: PaymentMethod =
    params.requestedPaymentMethod === 'prepaid-whatsapp'
      ? 'prepaid-whatsapp'
      : razorpayConfigured
        ? 'razorpay'
        : 'prepaid-whatsapp'

  // Idempotency return for duplicate checkout requests
  if (params.idempotencyKey && isDbEnabled()) {
    await connectToDatabase()
    const existing = await OrderModel.findOne({
      'customer.uid': params.uid,
      idempotencyKey: params.idempotencyKey,
    })
      .select('-__v')
      .lean()
    if (existing) {
      const mapped = toOrder(existing as unknown as Parameters<typeof toOrder>[0])
      const rawExpires = (existing as { expiresAt?: Date | string | null }).expiresAt
      const isExpired = Boolean(rawExpires && new Date(rawExpires).getTime() <= Date.now())
      const canReturnRazorpay =
        mapped.paymentMethod === 'razorpay' &&
        mapped.status === 'pending' &&
        mapped.paymentStatus !== 'paid' &&
        !isExpired &&
        Boolean(mapped.razorpayOrderId) &&
        razorpayConfigured
      const razorpayDetails = canReturnRazorpay
        ? {
            keyId: getRazorpayKeyId(),
            orderId: mapped.razorpayOrderId!,
            amountPaise: Math.round(
              (mapped.onlineAdvanceExpected ?? mapped.totalAmount ?? mapped.subtotal) * 100,
            ),
            currency: 'INR' as const,
          }
        : null
      return { orderNumber: mapped.orderNumber, order: mapped, razorpay: razorpayDetails }
    }
  }

  if (isDbEnabled()) {
    await connectToDatabase()
    const now = new Date()
    const recentCutoff = new Date(now.getTime() - 30 * 60 * 1000)
    const activePendingCount = await OrderModel.countDocuments({
      'customer.uid': params.uid,
      status: 'pending',
      inventoryReserved: true,
      $or: [
        { expiresAt: { $gt: now } },
        { expiresAt: { $exists: false }, createdAt: { $gte: recentCutoff } },
      ],
    })
    if (activePendingCount >= 5) {
      throw new AppError(
        'You have several pending unpaid orders. Please complete one or wait until active reservations expire.',
        429,
        'TOO_MANY_PENDING_ORDERS',
      )
    }
  }

  const quote = await priceCartItems({
    items: params.items,
    pincode: params.customer.pincode,
    couponCode: params.couponCode,
    uid: params.uid,
    requestedOnlineAmount: params.requestedOnlineAmount,
    paymentChoice: params.paymentChoice,
  })
  const onlinePayable = quote.partialPayment.eligible
    ? quote.partialPayment.selectedOnlinePayable
    : quote.totalAmount

  if (params.couponCode && quote.couponError) {
    throw new AppError(quote.couponError, 400, 'INVALID_COUPON')
  }

  if (!quote.deliveryCompatible) {
    throw new AppError(
      `Fresh flower items (${quote.incompatibleProducts.join(', ')}) deliver only across Mumbai & Thane pincodes. Remove fresh flowers or change delivery pincode.`,
      400,
      'DELIVERY_ZONE_INCOMPATIBLE',
    )
  }

  if (!isDbEnabled()) {
    const orderNumber = generateOrderNumber()
    const simulated: Order = {
      orderNumber,
      items: quote.items,
      subtotal: quote.subtotal,
      discountAmount: quote.discountAmount,
      shippingFee: quote.shippingFee,
      partialPaymentFee: quote.partialPaymentFee,
      totalAmount: quote.totalAmount,
      ...(quote.couponCode ? { couponCode: quote.couponCode } : {}),
      currency: 'INR',
      customer: {
        ...params.customer,
        phone: params.phone ?? undefined,
        uid: params.uid,
      },
      paymentMethod: 'prepaid-whatsapp',
      paymentStatus: 'pending',
      paymentLedgerStatus: 'UNPAID',
      isPartialPaymentOrder: quote.partialPayment.eligible,
      onlineAdvanceExpected: onlinePayable,
      onlinePaidAmount: 0,
      offlineCollectedAmount: 0,
      outstandingBalance: quote.totalAmount,
      shippingZone: quote.shippingZone,
      ...(params.personalisation ? { personalisation: params.personalisation } : {}),
      ...(params.substitutionPreference ? { substitutionPreference: params.substitutionPreference } : {}),
      status: 'pending',
      createdAt: new Date().toISOString(),
    }
    return { orderNumber, order: simulated, razorpay: null }
  }

  const orderNumber = generateOrderNumber()
  // Razorpay keeps the 30 minute payment window. Prepaid (WhatsApp) orders hold
  // stock for a longer, configurable window before reconciliation cancels them.
  const expiresAt =
    paymentMethod === 'razorpay'
      ? new Date(Date.now() + 30 * 60 * 1000)
      : new Date(Date.now() + getPrepaidOrderExpiryMs())

  let reservedStockSnapshot: Array<{ slug: string; quantity: number }> = []
  let couponReserved = false
  let usedTransaction = false
  let createdOrder: Order

  if (quote.couponCode) {
    await incrementCouponUsage(quote.couponCode)
    couponReserved = true
  }

  try {
    createdOrder = await withOptionalTransaction(async (session) => {
      usedTransaction = Boolean(session)
      const reserved = await reserveStockBatch(quote.stockRequirements, session)
      reservedStockSnapshot = reserved
      const doc = new OrderModel({
        orderNumber,
        items: quote.partialPayment.itemSnapshots.map((it) => ({
          slug: it.slug,
          name: it.name,
          price: it.price,
          ...(typeof it.originalPrice === 'number' ? { originalPrice: it.originalPrice } : {}),
          quantity: it.quantity,
          image: it.image,
          itemType: it.itemType ?? 'standard',
          ...(it.hamperDetails ? { hamperDetails: it.hamperDetails } : {}),
          ...(it.personalisation ? { personalisation: it.personalisation } : {}),
          ...(it.substitutionPreference ? { substitutionPreference: it.substitutionPreference } : {}),
          partialPaymentAllowed: Boolean(it.partialPaymentAllowed),
          ...(typeof it.minAdvancePercent === 'number'
            ? { minAdvancePercent: it.minAdvancePercent }
            : {}),
        })),
        subtotal: quote.subtotal,
        discountAmount: quote.discountAmount,
        shippingFee: quote.shippingFee,
        partialPaymentFee: quote.partialPaymentFee,
        totalAmount: quote.totalAmount,
        couponCode: quote.couponCode ?? '',
        couponReserved,
        currency: 'INR',
        customer: {
          ...params.customer,
          phone: params.phone ?? undefined,
          uid: params.uid,
        },
        paymentMethod,
        paymentStatus: 'pending',
        paymentLedgerStatus: 'UNPAID',
        isPartialPaymentOrder: quote.partialPayment.eligible,
        onlineAdvanceExpected: onlinePayable,
        onlinePaidAmount: 0,
        offlineCollectedAmount: 0,
        outstandingBalance: quote.totalAmount,
        ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
        inventoryReserved: reserved.length > 0,
        reservedItems: reserved,
        shippingZone: quote.shippingZone,
        ...(params.personalisation ? { personalisation: params.personalisation } : {}),
        substitutionPreference: params.substitutionPreference ?? 'confirm-whatsapp',
        status: 'pending',
        statusHistory: [
          {
            status: 'pending',
            note:
              paymentMethod === 'razorpay'
                ? 'Prepaid order reserved, awaiting Razorpay payment'
                : 'Prepaid order reserved via WhatsApp confirmation',
            updatedBy: 'system',
          },
        ],
        ...(expiresAt ? { expiresAt } : {}),
      })

      const saved = await doc.save(session ? { session } : undefined)
      return toOrder(saved.toObject() as unknown as Parameters<typeof toOrder>[0])
    })
  } catch (error) {
    // Release coupon reservation on any failure before payment handoff
    if (couponReserved && quote.couponCode) {
      await releaseCouponUsage(quote.couponCode).catch(() => null)
    }
    if (!usedTransaction && reservedStockSnapshot.length > 0) {
      await releaseStockBatch(reservedStockSnapshot, undefined, true).catch((releaseErr) => {
        console.error('[payments] failed to release aborted-checkout stock:', releaseErr)
      })
    }
    if (params.idempotencyKey && isDuplicateKeyError(error)) {
      const keyPattern = (error as { keyPattern?: Record<string, unknown> } | null)?.keyPattern
      if (!keyPattern || 'idempotencyKey' in keyPattern || 'customer.uid' in keyPattern) {
        return resolveDuplicateIdempotentCheckout({
          uid: params.uid,
          idempotencyKey: params.idempotencyKey,
          razorpayConfigured,
        })
      }
    }
    throw error
  }

  await upsertCustomerAddress(params.uid, params.phone, params.customer.name, {
    address: params.customer.address,
    addressLine2: params.customer.addressLine2,
    landmark: params.customer.landmark,
    city: params.customer.city,
    state: params.customer.state,
    pincode: params.customer.pincode,
    deliveryInstructions: params.customer.deliveryInstructions,
  })

  if (paymentMethod !== 'razorpay') {
    await clearCustomerCart(params.uid).catch(() => null)
    return { orderNumber: createdOrder.orderNumber, order: createdOrder, razorpay: null }
  }

  const amountPaise = Math.round(onlinePayable * 100)
  try {
    const rzpOrder = await createRazorpayOrder({
      amountPaise,
      currency: 'INR',
      receipt: createdOrder.orderNumber,
      notes: {
        orderNumber: createdOrder.orderNumber,
        uid: params.uid,
      },
    })

    await OrderModel.updateOne(
      { orderNumber: createdOrder.orderNumber },
      { $set: { razorpayOrderId: rzpOrder.id } },
    )
    try {
      await PaymentModel.create({
        orderNumber: createdOrder.orderNumber,
        uid: params.uid,
        provider: 'razorpay',
        razorpayOrderId: rzpOrder.id,
        amount: onlinePayable,
        amountPaise,
        currency: 'INR',
        status: 'created',
        rawPayload: rzpOrder,
      })
    } catch (payCreateErr) {
      console.error(
        `[payments] Razorpay order ${rzpOrder.id} created for #${createdOrder.orderNumber} but PaymentModel insert failed:`,
        payCreateErr,
      )
      throw payCreateErr
    }

    return {
      orderNumber: createdOrder.orderNumber,
      order: { ...createdOrder, razorpayOrderId: rzpOrder.id },
      razorpay: {
        keyId: getRazorpayKeyId(),
        orderId: rzpOrder.id,
        amountPaise,
        currency: 'INR',
      },
    }
  } catch (err) {
    // Compensate inventory & coupon reservation if Razorpay order creation failed
    if (reservedStockSnapshot.length > 0) {
      await releaseStockBatch(reservedStockSnapshot, undefined, true).catch((releaseErr) => {
        console.error('[payments] failed to release stock after Razorpay error:', releaseErr)
      })
    }
    if (couponReserved && quote.couponCode) {
      await releaseCouponUsage(quote.couponCode).catch(() => null)
    }
    await OrderModel.updateOne(
      { orderNumber: createdOrder.orderNumber },
      {
        $set: {
          status: 'cancelled',
          paymentStatus: 'failed',
          inventoryReserved: false,
          couponReserved: false,
        },
        $push: {
          statusHistory: {
            status: 'cancelled',
            note: 'Razorpay payment order initialization failed',
            updatedBy: 'system',
            updatedAt: new Date(),
          },
        },
      },
    ).catch(() => null)
    throw err
  }
}

export async function createRazorpayOrderForExistingOrder(params: {
  orderNumber: string
  uid: string
}) {
  requireDbEnabled()
  const liveSettings = await getLiveSiteSettings()
  if (liveSettings.storeMode === 'MAINTENANCE_MODE') {
    throw new AppError(
      liveSettings.maintenanceMessage ||
        'Bloom Blossom is under maintenance. Existing orders remain safe.',
      503,
      'STORE_MAINTENANCE',
    )
  }
  await assertCustomerEligibleForCheckout(params.uid)
  await connectToDatabase()

  const order = await OrderModel.findOne({
    orderNumber: params.orderNumber,
    'customer.uid': params.uid,
  }).lean()

  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND')
  }
  if (order.paymentStatus === 'paid') {
    throw new AppError('Order is already paid.', 409, 'ALREADY_PAID')
  }
  if (order.status === 'cancelled' || order.status === 'refunded') {
    throw new AppError(`Cannot pay for a ${order.status} order.`, 409, 'INVALID_ORDER_STATE')
  }
  if (order.expiresAt && new Date(order.expiresAt).getTime() <= Date.now()) {
    throw new AppError(
      'Payment window for this reserved order has expired. Please place a fresh order.',
      409,
      'ORDER_EXPIRED',
    )
  }

  const totalAmount = order.onlineAdvanceExpected ?? order.totalAmount ?? order.subtotal
  const amountPaise = Math.round(totalAmount * 100)

  if (order.razorpayOrderId) {
    const existingPayment = await PaymentModel.findOne({
      razorpayOrderId: order.razorpayOrderId,
      status: 'created',
      amountPaise,
    }).lean()
    if (existingPayment) {
      return {
        orderNumber: order.orderNumber,
        keyId: getRazorpayKeyId(),
        orderId: order.razorpayOrderId,
        amountPaise,
        currency: 'INR' as const,
      }
    }
  }

  const rzpOrder = await createRazorpayOrder({
    amountPaise,
    currency: 'INR',
    receipt: order.orderNumber,
    notes: {
      orderNumber: order.orderNumber,
      uid: params.uid,
    },
  })

  await Promise.all([
    OrderModel.updateOne(
      { orderNumber: order.orderNumber },
      {
        $set: {
          paymentMethod: 'razorpay',
          razorpayOrderId: rzpOrder.id,
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      },
    ),
    PaymentModel.updateMany(
      { orderNumber: order.orderNumber, status: 'created', razorpayOrderId: { $ne: rzpOrder.id } },
      {
        $set: {
          status: 'failed',
          failureCode: 'SUPERSEDED',
          failureReason: 'Superseded by newer payment order retry',
        },
      },
    ),
    PaymentModel.create({
      orderNumber: order.orderNumber,
      uid: params.uid,
      provider: 'razorpay',
      razorpayOrderId: rzpOrder.id,
      amount: totalAmount,
      amountPaise,
      currency: 'INR',
      status: 'created',
      rawPayload: rzpOrder,
    }),
  ])

  return {
    orderNumber: order.orderNumber,
    keyId: getRazorpayKeyId(),
    orderId: rzpOrder.id,
    amountPaise,
    currency: 'INR' as const,
  }
}

async function markOrderPaidIdempotently(params: {
  orderNumber: string
  razorpayOrderId: string
  razorpayPaymentId: string
  method?: string
  rawPayload?: unknown
  actor: string
}): Promise<{ order: Order; alreadyPaid: boolean }> {
  const existing = await OrderModel.findOne({ orderNumber: params.orderNumber })
  if (!existing) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND')
  }

  if (existing.paymentStatus === 'paid') {
    if (
      existing.razorpayPaymentId &&
      existing.razorpayPaymentId !== params.razorpayPaymentId
    ) {
      const dupAmount = existing.onlineAdvanceExpected ?? existing.totalAmount ?? existing.subtotal ?? 0
      await PaymentModel.findOneAndUpdate(
        { razorpayOrderId: params.razorpayOrderId },
        {
          $setOnInsert: {
            amount: dupAmount,
            amountPaise: Math.round(dupAmount * 100),
          },
          $set: {
            orderNumber: existing.orderNumber,
            uid: existing.customer?.uid ?? null,
            razorpayPaymentId: params.razorpayPaymentId,
            method: params.method ?? '',
            status: 'captured',
            ...(params.rawPayload ? { rawPayload: params.rawPayload } : {}),
          },
        },
        { upsert: true },
      )
      await OrderModel.updateOne(
        { orderNumber: existing.orderNumber },
        {
          $set: { refundRequired: true },
          $push: {
            statusHistory: {
              status: existing.status,
              note: `DUPLICATE Razorpay capture (${params.razorpayPaymentId}) on superseded order ${params.razorpayOrderId} — manual refund required`,
              updatedBy: params.actor,
              updatedAt: new Date(),
            },
          },
        },
      )
    }
    return {
      order: toOrder(existing.toObject() as unknown as Parameters<typeof toOrder>[0]),
      alreadyPaid: true,
    }
  }

  const previousStatus = (existing.status ?? 'pending') as OrderStatus
  const isAlreadyRefunded = previousStatus === 'refunded'
  const lateCapture = previousStatus === 'cancelled'
  const orderTotalAmount = existing.totalAmount ?? existing.subtotal
  const paidOnline = existing.onlineAdvanceExpected ?? orderTotalAmount
  const existingOffline = existing.offlineCollectedAmount ?? 0
  const isPartialOrder = Boolean(existing.isPartialPaymentOrder) && paidOnline < orderTotalAmount
  const nextLedgerStatus = deriveLedgerStatus(orderTotalAmount, paidOnline + existingOffline)
  const nextOutstanding = Math.max(0, orderTotalAmount - (paidOnline + existingOffline))

  let nextStatus: OrderStatus = previousStatus
  if (previousStatus === 'pending' || previousStatus === 'sent-via-whatsapp') {
    nextStatus = 'confirmed'
  }

  let recoveredItems: Array<{ slug: string; quantity: number }> = []
  let refundRequired = Boolean(existing.refundRequired) || isAlreadyRefunded
  let historyNote = isAlreadyRefunded
    ? `Razorpay capture (${params.razorpayPaymentId}) arrived on refunded order — refund review required`
    : isPartialOrder
      ? `Razorpay advance ₹${paidOnline} captured (${params.razorpayPaymentId}); remaining ₹${nextOutstanding} due direct to Bloom Blossom`
      : `Razorpay payment captured (${params.razorpayPaymentId})`

  if (lateCapture) {
    // Stock was released when the order was cancelled. Try to take it back
    // before confirming; if it is gone, the payment must be refunded.
    try {
      recoveredItems = await reserveStockBatch(extractOrderStockItems(existing.items ?? []))
      nextStatus = 'confirmed'
      historyNote = `Late Razorpay capture (${params.razorpayPaymentId}) on ${previousStatus} order — stock re-reserved, order reopened`
    } catch (error) {
      if (!(error instanceof AppError)) throw error
      refundRequired = true
      nextStatus = previousStatus
      historyNote = `Late Razorpay capture (${params.razorpayPaymentId}) on ${previousStatus} order — stock unavailable, refund required`
      console.error(
        `[payments] late capture needs manual refund for ${params.orderNumber}:`,
        error.message,
      )
    }
  }

  const collectionEntry = {
    id: `rzp_${params.razorpayPaymentId}`,
    source: 'razorpay' as const,
    method: params.method || 'razorpay',
    amount: paidOnline,
    referenceNumber: params.razorpayPaymentId,
    note: isPartialOrder ? 'Online partial advance' : 'Full prepaid payment',
    collectedBy: params.actor,
    collectedAt: new Date(),
  }

  const updated = await OrderModel.findOneAndUpdate(
    {
      orderNumber: params.orderNumber,
      paymentStatus: { $ne: 'paid' },
    },
    {
      $set: {
        paymentMethod: 'razorpay',
        paymentStatus: 'paid',
        paymentLedgerStatus: nextLedgerStatus,
        onlinePaidAmount: paidOnline,
        outstandingBalance: nextOutstanding,
        razorpayOrderId: params.razorpayOrderId,
        razorpayPaymentId: params.razorpayPaymentId,
        paidAt: new Date(),
        status: nextStatus,
        refundRequired,
        ...(recoveredItems.length > 0
          ? { inventoryReserved: true, reservedItems: recoveredItems }
          : {}),
      },
      $unset: { expiresAt: 1 },
      $push: {
        collectionEntries: collectionEntry,
        statusHistory: {
          status: nextStatus,
          note: historyNote,
          updatedBy: params.actor,
          updatedAt: new Date(),
        },
      },
    },
    { returnDocument: 'after' },
  )

  if (!updated) {
    // A concurrent webhook confirmed the order first. Undo our extra reservation.
    if (recoveredItems.length > 0) {
      await releaseStockBatch(recoveredItems, undefined, true).catch((releaseErr) => {
        console.error('[payments] failed to release duplicate late-capture stock:', releaseErr)
      })
    }
    const fresh = await OrderModel.findOne({ orderNumber: params.orderNumber }).lean()
    return {
      order: toOrder(fresh as unknown as Parameters<typeof toOrder>[0]),
      alreadyPaid: true,
    }
  }

  await PaymentModel.findOneAndUpdate(
    { razorpayOrderId: params.razorpayOrderId },
    {
      $setOnInsert: {
        amount: paidOnline,
        amountPaise: Math.round(paidOnline * 100),
      },
      $set: {
        orderNumber: updated.orderNumber,
        uid: updated.customer?.uid ?? null,
        razorpayPaymentId: params.razorpayPaymentId,
        method: params.method ?? '',
        status: 'captured',
        ...(params.rawPayload ? { rawPayload: params.rawPayload } : {}),
      },
    },
    { upsert: true },
  )

  if (updated.couponCode && !updated.couponReserved && !refundRequired) {
    const incOk = await incrementCouponUsage(updated.couponCode)
      .then(() => true)
      .catch((err) => {
        console.warn('[payments] coupon usage increment warning:', err)
        return false
      })
    if (incOk) {
      await OrderModel.updateOne(
        { orderNumber: updated.orderNumber },
        { $set: { couponReserved: true } },
      ).catch(() => null)
    }
  }

  if (updated.customer?.uid) {
    await clearCustomerCart(updated.customer.uid).catch(() => null)
  }

  return {
    order: toOrder(updated.toObject() as unknown as Parameters<typeof toOrder>[0]),
    alreadyPaid: false,
  }
}

export async function verifyAndCaptureRazorpayPayment(params: {
  uid: string
  orderNumber: string
  razorpayOrderId: string
  razorpayPaymentId: string
  razorpaySignature: string
}) {
  requireDbEnabled()
  await connectToDatabase()

  const order = await OrderModel.findOne({
    orderNumber: params.orderNumber,
    'customer.uid': params.uid,
  }).lean()

  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND')
  }
  if (order.razorpayOrderId !== params.razorpayOrderId) {
    throw new AppError('Razorpay order mismatch.', 400, 'ORDER_ID_MISMATCH')
  }

  const validSig = verifyRazorpayPaymentSignature({
    razorpayOrderId: params.razorpayOrderId,
    razorpayPaymentId: params.razorpayPaymentId,
    razorpaySignature: params.razorpaySignature,
  })
  if (!validSig) {
    throw new AppError('Invalid payment signature.', 400, 'INVALID_SIGNATURE')
  }

  if (order.paymentStatus === 'paid') {
    return {
      alreadyPaid: true,
      order: toOrder(order as unknown as Parameters<typeof toOrder>[0]),
    }
  }

  const payment = await fetchRazorpayPayment(params.razorpayPaymentId)
  const expectedPaise = Math.round(
    (order.onlineAdvanceExpected ?? order.totalAmount ?? order.subtotal) * 100,
  )
  if (
    payment.order_id !== params.razorpayOrderId ||
    payment.amount !== expectedPaise ||
    (payment.currency && payment.currency.toUpperCase() !== 'INR')
  ) {
    throw new AppError('Payment amount, currency, or order verification failed.', 400, 'PAYMENT_MISMATCH')
  }
  // Settle an authorized payment before confirming the order. Auto-capture may
  // be disabled on the Razorpay account, so capture explicitly and re-read.
  const settled = await ensureRazorpayPaymentCaptured(payment)

  return markOrderPaidIdempotently({
    orderNumber: order.orderNumber,
    razorpayOrderId: params.razorpayOrderId,
    razorpayPaymentId: params.razorpayPaymentId,
    method: settled.method,
    rawPayload: settled,
    actor: 'razorpay:verify',
  })
}

export async function processRazorpayWebhook(params: {
  rawBody: string
  signature: string | null
  eventIdHeader?: string | null
}): Promise<{ duplicate: boolean; eventType: string; handled: boolean }> {
  requireDbEnabled()

  if (!verifyRazorpayWebhookSignature(params.rawBody, params.signature)) {
    throw new AppError('Invalid webhook signature.', 401, 'INVALID_WEBHOOK_SIGNATURE')
  }

  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(params.rawBody) as Record<string, unknown>
  } catch {
    throw new AppError('Invalid JSON webhook payload.', 400, 'INVALID_JSON')
  }

  const eventType = String(payload.event || '')
  const eventId =
    params.eventIdHeader?.trim() ||
    createHash('sha256').update(params.rawBody).digest('hex')

  await connectToDatabase()

  // Atomic deduplication gate: insert as 'processing' first and reclaim 'failed' or stale (>5m) 'processing'.
  const staleProcessingCutoff = new Date(Date.now() - 5 * 60 * 1000)
  try {
    await WebhookEventModel.create({
      provider: 'razorpay',
      eventId,
      eventType: eventType || 'unknown',
      signatureValid: true,
      status: 'processing',
      processedAt: new Date(),
      payload,
    })
  } catch (err: unknown) {
    const code = (err as { code?: number } | null)?.code
    if (code === 11000) {
      const reclaimed = await WebhookEventModel.findOneAndUpdate(
        {
          provider: 'razorpay',
          eventId,
          $or: [
            { status: 'failed' },
            { status: 'processing', processedAt: { $lt: staleProcessingCutoff } },
          ],
        },
        { $set: { status: 'processing', error: '', processedAt: new Date() } },
      ).lean()
      if (!reclaimed) {
        return { duplicate: true, eventType, handled: false }
      }
    } else {
      throw err
    }
  }

  try {
    const payloadEntity = payload.payload as
      | {
          payment?: { entity?: Record<string, unknown> }
          order?: { entity?: Record<string, unknown> }
          refund?: { entity?: Record<string, unknown> }
        }
      | undefined

    const paymentEntity = payloadEntity?.payment?.entity
    const orderEntity = payloadEntity?.order?.entity
    const refundEntity = payloadEntity?.refund?.entity

    if (
      eventType === 'payment.captured' ||
      eventType === 'payment.authorized' ||
      eventType === 'order.paid'
    ) {
      const rzpOrderId = String(paymentEntity?.order_id || orderEntity?.id || '')
      const rzpPaymentId = String(paymentEntity?.id || '')
      let amount = Number(paymentEntity?.amount ?? orderEntity?.amount_paid ?? 0)
      let currency = String(paymentEntity?.currency || orderEntity?.currency || 'INR').toUpperCase()
      let method = String(paymentEntity?.method || '')

      let orderDoc = rzpOrderId ? await OrderModel.findOne({ razorpayOrderId: rzpOrderId }).lean() : null
      if (!orderDoc && rzpOrderId) {
        const payFallback = await PaymentModel.findOne({ razorpayOrderId: rzpOrderId })
          .select('orderNumber')
          .lean<{ orderNumber?: string }>()
        if (payFallback?.orderNumber) {
          orderDoc = await OrderModel.findOne({ orderNumber: payFallback.orderNumber }).lean()
        }
      }

      if (orderDoc && rzpOrderId && rzpPaymentId) {
        const expectedPaise = Math.round(
          (orderDoc.onlineAdvanceExpected ?? orderDoc.totalAmount ?? orderDoc.subtotal) * 100,
        )
        if (eventType === 'payment.authorized') {
          const livePayment = await fetchRazorpayPayment(rzpPaymentId)
          if (
            livePayment.order_id !== rzpOrderId ||
            livePayment.amount !== expectedPaise ||
            (livePayment.currency && livePayment.currency.toUpperCase() !== 'INR')
          ) {
            await WebhookEventModel.updateOne(
              { provider: 'razorpay', eventId },
              {
                $set: {
                  status: 'failed',
                  error: `Authorized payment mismatch: expected ${expectedPaise} INR for ${rzpOrderId}, got ${livePayment.amount} ${livePayment.currency} for ${livePayment.order_id}`,
                },
              },
            )
            return { duplicate: false, eventType, handled: false }
          }
          const settled = await ensureRazorpayPaymentCaptured(livePayment)
          amount = settled.amount
          currency = (settled.currency || 'INR').toUpperCase()
          method = settled.method
        }

        if (amount === expectedPaise && currency === 'INR') {
          await markOrderPaidIdempotently({
            orderNumber: orderDoc.orderNumber,
            razorpayOrderId: rzpOrderId,
            razorpayPaymentId: rzpPaymentId,
            method,
            rawPayload: payload,
            actor: `razorpay:webhook:${eventType}`,
          })
          await WebhookEventModel.updateOne(
            { provider: 'razorpay', eventId },
            { $set: { status: 'processed', processedAt: new Date() } },
          )
        } else {
          await WebhookEventModel.updateOne(
            { provider: 'razorpay', eventId },
            {
              $set: {
                status: 'failed',
                error: `Amount/currency mismatch: expected ${expectedPaise} INR, got ${amount} ${currency}`,
              },
            },
          )
        }
      } else {
        await WebhookEventModel.updateOne(
          { provider: 'razorpay', eventId },
          { $set: { status: 'ignored', processedAt: new Date(), error: 'Matching order not found' } },
        )
      }
      return { duplicate: false, eventType, handled: true }
    }

    if (eventType === 'payment.failed') {
      const rzpOrderId = String(paymentEntity?.order_id || '')
      const rzpPaymentId = String(paymentEntity?.id || '')
      const failureCode = String(paymentEntity?.error_code || '')
      const failureReason = String(paymentEntity?.error_description || '')

      if (rzpOrderId) {
        await PaymentModel.updateOne(
          { razorpayOrderId: rzpOrderId, status: { $nin: ['captured', 'refunded', 'partially-refunded'] } },
          {
            $set: {
              ...(rzpPaymentId ? { razorpayPaymentId: rzpPaymentId } : {}),
              status: 'failed',
              failureCode,
              failureReason,
              rawPayload: paymentEntity,
            },
          },
        )
        await OrderModel.updateOne(
          { razorpayOrderId: rzpOrderId, paymentStatus: { $ne: 'paid' } },
          { $set: { paymentStatus: 'failed' } },
        )
      }
      await WebhookEventModel.updateOne(
        { provider: 'razorpay', eventId },
        { $set: { status: 'processed', processedAt: new Date() } },
      )
      return { duplicate: false, eventType, handled: true }
    }

    if (eventType === 'refund.created' || eventType === 'refund.processed') {
      const rzpPaymentId = String(refundEntity?.payment_id || '')
      const refundId = String(refundEntity?.id || '')
      const refundPaise = Number(refundEntity?.amount || 0)
      const refundInr = Math.round(refundPaise / 100)

      if (rzpPaymentId && refundId && Number.isFinite(refundInr) && refundInr > 0) {
        const updatedPay = await PaymentModel.findOneAndUpdate(
          { razorpayPaymentId: rzpPaymentId, refundIds: { $ne: refundId } },
          {
            $addToSet: { refundIds: refundId },
            $inc: { refundedAmount: refundInr },
          },
          { returnDocument: 'after' },
        )
        if (updatedPay) {
          const isFull = updatedPay.refundedAmount >= updatedPay.amount
          await PaymentModel.updateOne(
            { _id: updatedPay._id },
            { $set: { status: isFull ? 'refunded' : 'partially-refunded' } },
          )

          const orderDoc = await OrderModel.findOne({ orderNumber: updatedPay.orderNumber })
          if (orderDoc) {
            const setFields: Record<string, unknown> = {
              paymentStatus: isFull ? 'refunded' : 'partially-refunded',
            }
            if (isFull) {
              setFields.refundRequired = false
              setFields.status = 'refunded'
              setFields.onlinePaidAmount = Math.max(0, (orderDoc.onlinePaidAmount ?? 0) - refundInr)
              if ((orderDoc.offlineCollectedAmount ?? 0) === 0) {
                setFields.paymentLedgerStatus = 'REFUNDED'
                setFields.outstandingBalance = 0
              }
              const invClaim = await OrderModel.findOneAndUpdate(
                { orderNumber: orderDoc.orderNumber, inventoryReserved: true, status: { $ne: 'delivered' } },
                { $set: { inventoryReserved: false } },
              ).lean()
              if (invClaim) {
                const hasExact =
                  Array.isArray(orderDoc.reservedItems) && orderDoc.reservedItems.length > 0
                const releaseItems = hasExact
                  ? orderDoc.reservedItems.map((i) => ({ slug: i.slug, quantity: i.quantity }))
                  : extractOrderStockItems(orderDoc.items)
                await releaseStockBatch(releaseItems, undefined, hasExact)
              }
              if (orderDoc.couponCode) {
                const couponClaim = await OrderModel.findOneAndUpdate(
                  { orderNumber: orderDoc.orderNumber, couponReserved: true },
                  { $set: { couponReserved: false } },
                ).lean()
                if (couponClaim) {
                  await releaseCouponUsage(orderDoc.couponCode).catch(() => null)
                }
              }
            }
            const offlineNote =
              isFull && (orderDoc.offlineCollectedAmount ?? 0) > 0
                ? ` — manual refund required for ₹${orderDoc.offlineCollectedAmount} offline collection`
                : ''
            await OrderModel.updateOne(
              { orderNumber: orderDoc.orderNumber },
              {
                $set: setFields,
                $push: {
                  statusHistory: {
                    status: isFull ? 'refunded' : orderDoc.status,
                    note: `Razorpay webhook refund ${refundId} (₹${refundInr})${offlineNote}`,
                    updatedBy: 'razorpay:webhook',
                    updatedAt: new Date(),
                  },
                },
              },
            )
          }
        }
      }
      await WebhookEventModel.updateOne(
        { provider: 'razorpay', eventId },
        { $set: { status: 'processed', processedAt: new Date() } },
      )
      return { duplicate: false, eventType, handled: true }
    }

    await WebhookEventModel.updateOne(
      { provider: 'razorpay', eventId },
      { $set: { status: 'ignored' } },
    )
    return { duplicate: false, eventType, handled: false }
  } catch (err) {
    await WebhookEventModel.updateOne(
      { provider: 'razorpay', eventId },
      {
        $set: {
          status: 'failed',
          error: err instanceof Error ? err.message : 'Webhook processing failed',
        },
      },
    ).catch(() => null)
    throw err
  }
}

export async function issueOrderRefund(params: {
  orderNumber: string
  amountInr?: number
  reason?: string
  ip?: string
}) {
  const parsedInput = refundRequestSchema.safeParse({
    ...(params.amountInr !== undefined ? { amountInr: params.amountInr } : {}),
    ...(params.reason !== undefined ? { reason: params.reason } : {}),
  })
  if (!parsedInput.success) {
    throw new AppError(
      parsedInput.error.issues[0]?.message || 'Invalid refund details.',
      400,
      'INVALID_REFUND_INPUT',
    )
  }

  requireDbEnabled()
  await connectToDatabase()

  const order = await OrderModel.findOne({ orderNumber: params.orderNumber })
  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND')
  }
  if (!order.razorpayPaymentId || !order.razorpayOrderId) {
    throw new AppError('No Razorpay payment found for this order.', 400, 'NO_RAZORPAY_PAYMENT')
  }

  const staleLockCutoff = new Date(Date.now() - 2 * 60 * 1000)
  const payment = await PaymentModel.findOneAndUpdate(
    {
      razorpayPaymentId: order.razorpayPaymentId,
      status: { $in: ['captured', 'partially-refunded'] },
      $or: [{ refundInProgress: { $ne: true } }, { refundLockAt: { $lt: staleLockCutoff } }],
    },
    { $set: { refundInProgress: true, refundLockAt: new Date() } },
    { returnDocument: 'after' },
  )
  if (!payment) {
    const existingPayment = await PaymentModel.findOne({ razorpayPaymentId: order.razorpayPaymentId }).lean()
    if (existingPayment?.refundInProgress) {
      throw new AppError('A refund is already in progress for this payment.', 409, 'REFUND_IN_PROGRESS')
    }
    throw new AppError('Order payment is not eligible for refund.', 409, 'NOT_REFUNDABLE')
  }

  let refundRecorded = false

  try {
    const existingAttempt = payment.refundAttempt
    const remainingInr = Math.max(0, payment.amount - payment.refundedAmount)
    let refundInr = parsedInput.data.amountInr ?? existingAttempt?.amountInr ?? remainingInr

    if (!Number.isFinite(refundInr) || refundInr <= 0 || refundInr > remainingInr) {
      throw new AppError(
        `Refund amount must be between ₹1 and ₹${remainingInr}.`,
        400,
        'INVALID_REFUND_AMOUNT',
      )
    }

    const attemptId = existingAttempt?.id || randomUUID()
    if (!existingAttempt?.id) {
      // Persist the attempt before calling Razorpay so a crash between the
      // call and the local write can be reconciled on the next attempt.
      await PaymentModel.updateOne(
        { _id: payment._id },
        { $set: { refundAttempt: { id: attemptId, amountInr: refundInr, createdAt: new Date() } } },
      )
    }

    let refundRes: RazorpayRefundResponse | null = null
    if (existingAttempt?.id) {
      const listed = await fetchRazorpayPaymentRefunds(order.razorpayPaymentId)
      refundRes =
        listed.items.find(
          (r) => r.notes?.refundAttemptId === attemptId && r.status !== 'failed',
        ) ?? null
    }

    if (refundRes) {
      // Already created by an earlier attempt: record Razorpay's real amount.
      refundInr = Math.round(refundRes.amount / 100)
    } else {
      refundRes = await refundRazorpayPayment({
        paymentId: order.razorpayPaymentId,
        amountPaise: Math.round(refundInr * 100),
        notes: {
          orderNumber: order.orderNumber,
          reason: params.reason || 'Admin issued refund',
          refundAttemptId: attemptId,
        },
      })
    }

    // Record the refund id exactly once, even if this runs twice.
    const updatedPayment = await PaymentModel.findOneAndUpdate(
      { _id: payment._id, refundIds: { $ne: refundRes.id } },
      {
        $addToSet: { refundIds: refundRes.id },
        $inc: { refundedAmount: refundInr },
      },
      { returnDocument: 'after' },
    )
    const settledPayment = updatedPayment ?? (await PaymentModel.findById(payment._id))
    if (!settledPayment) {
      throw new AppError('Payment record missing after refund.', 500, 'REFUND_STATE_ERROR')
    }

    const isFull = settledPayment.refundedAmount >= settledPayment.amount
    await PaymentModel.updateOne(
      { _id: payment._id },
      {
        $set: {
          status: isFull ? 'refunded' : 'partially-refunded',
          refundInProgress: false,
        },
        $unset: { refundLockAt: 1, refundAttempt: 1 },
      },
    )

    const currentOrder = await OrderModel.findOne({ orderNumber: order.orderNumber }).lean()
    if (currentOrder) {
      const setFields: Record<string, unknown> = {
        paymentStatus: isFull ? 'refunded' : 'partially-refunded',
      }
      if (isFull) {
        setFields.refundRequired = false
        setFields.status = 'refunded'
        setFields.onlinePaidAmount = Math.max(0, (currentOrder.onlinePaidAmount ?? 0) - refundInr)
        if ((currentOrder.offlineCollectedAmount ?? 0) === 0) {
          setFields.paymentLedgerStatus = 'REFUNDED'
          setFields.outstandingBalance = 0
        }
        const invClaim = await OrderModel.findOneAndUpdate(
          { orderNumber: currentOrder.orderNumber, inventoryReserved: true, status: { $ne: 'delivered' } },
          { $set: { inventoryReserved: false } },
        ).lean()
        if (invClaim) {
          const hasExact =
            Array.isArray(currentOrder.reservedItems) && currentOrder.reservedItems.length > 0
          const releaseItems = hasExact
            ? currentOrder.reservedItems.map((i) => ({ slug: i.slug, quantity: i.quantity }))
            : extractOrderStockItems(currentOrder.items)
          await releaseStockBatch(releaseItems, undefined, hasExact)
        }
        if (currentOrder.couponCode) {
          const couponClaim = await OrderModel.findOneAndUpdate(
            { orderNumber: currentOrder.orderNumber, couponReserved: true },
            { $set: { couponReserved: false } },
          ).lean()
          if (couponClaim) {
            await releaseCouponUsage(currentOrder.couponCode).catch(() => null)
          }
        }
      }
      const offlineNote =
        isFull && (currentOrder.offlineCollectedAmount ?? 0) > 0
          ? ` — manual refund required for ₹${currentOrder.offlineCollectedAmount} offline collection`
          : ''
      await OrderModel.updateOne(
        { orderNumber: currentOrder.orderNumber },
        {
          $set: setFields,
          $push: {
            statusHistory: {
              status: isFull ? 'refunded' : currentOrder.status,
              note: `Refund ₹${refundInr} issued (${refundRes.id}): ${parsedInput.data.reason || 'Admin refund'}${offlineNote}`,
              updatedBy: 'admin',
              updatedAt: new Date(),
            },
          },
        },
      )
    }

    refundRecorded = true

    await logAdminAction({
      action: 'payment.refund',
      entityType: 'order',
      entityId: order.orderNumber,
      summary: `Issued ₹${refundInr} refund (${refundRes.id}) for order #${order.orderNumber}`,
      ip: params.ip,
    })

    return {
      refundId: refundRes.id,
      refundedInr: refundInr,
      paymentStatus: isFull ? 'refunded' : 'partially-refunded',
      orderStatus: isFull ? 'refunded' : currentOrder?.status ?? order.status,
    }
  } finally {
    if (!refundRecorded) {
      // Keep the attempt marker for reconciliation, but release the lock so an
      // operator or the scheduler can retry without a second refund.
      await PaymentModel.updateOne(
        { _id: payment._id },
        {
          $set: {
            refundInProgress: false,
            refundLockAt: new Date(Date.now() - 2 * 60 * 1000),
          },
        },
      ).catch(() => null)
    }
  }
}

const RECONCILE_BATCH_SIZE = 50

/**
 * Cancels one unpaid, expired order exactly once.
 *
 * Step 1 atomically claims the inventory release by flipping `inventoryReserved`
 * to false. Step 2 returns the stock. Step 3 cancels the order. Each step is a
 * single atomic update, so repeated or concurrent reconciliation cannot release
 * the same reservation twice.
 */
async function expireUnpaidOrder(orderId: string): Promise<'cancelled' | 'skipped'> {
  const inventoryOwner = await OrderModel.findOneAndUpdate(
    { _id: orderId, status: 'pending', paymentStatus: { $ne: 'paid' }, inventoryReserved: true },
    { $set: { inventoryReserved: false } },
    { returnDocument: 'before' },
  )

  let releasedItems: Array<{ slug: string; quantity: number }> = []
  let releasedExactly = false

  if (inventoryOwner) {
    releasedExactly =
      Array.isArray(inventoryOwner.reservedItems) && inventoryOwner.reservedItems.length > 0
    releasedItems = releasedExactly
      ? inventoryOwner.reservedItems!.map((item) => ({
          slug: item.slug,
          quantity: item.quantity,
        }))
      : extractOrderStockItems(inventoryOwner.items ?? [])

    try {
      await releaseStockBatch(releasedItems, undefined, releasedExactly)
    } catch (error) {
      // Hand the reservation back so a later run retries instead of leaking stock.
      await OrderModel.updateOne(
        { _id: orderId, status: 'pending', inventoryReserved: false },
        { $set: { inventoryReserved: true } },
      ).catch(() => null)
      throw error
    }
  }

  const beforeCancel = await OrderModel.findOneAndUpdate(
    { _id: orderId, status: 'pending', paymentStatus: { $ne: 'paid' } },
    {
      $set: { status: 'cancelled', paymentStatus: 'failed', couponReserved: false },
      $unset: { expiresAt: 1 },
      $push: {
        statusHistory: {
          status: 'cancelled',
          note: 'Auto-cancelled after the unpaid order window expired',
          updatedBy: 'system:reconcile',
          updatedAt: new Date(),
        },
      },
    },
    { returnDocument: 'before' },
  )

  if (!beforeCancel) {
    // Another worker cancelled it, or a payment landed after the release.
    const current = await OrderModel.findById(orderId).select('status paymentStatus').lean()
    if (current?.paymentStatus === 'paid' && inventoryOwner && releasedItems.length > 0) {
      try {
        await reserveStockBatch(releasedItems)
        await OrderModel.updateOne(
          { _id: orderId, paymentStatus: 'paid', inventoryReserved: false },
          { $set: { inventoryReserved: true } },
        )
      } catch (error) {
        console.error(
          `[reconcile] could not re-reserve stock for paid order ${orderId}:`,
          error,
        )
        await OrderModel.updateOne(
          { _id: orderId },
          {
            $set: { refundRequired: true },
            $push: {
              statusHistory: {
                status: current.status,
                note: 'Stock could not be re-reserved after late payment — manual refund review required',
                updatedBy: 'system:reconcile',
                updatedAt: new Date(),
              },
            },
          },
        ).catch(() => null)
      }
    }
    return 'skipped'
  }

  if (beforeCancel.couponCode && beforeCancel.couponReserved) {
    await releaseCouponUsage(beforeCancel.couponCode).catch((error) => {
      console.warn('[reconcile] coupon usage release warning:', error)
    })
  }

  return 'cancelled'
}

/**
 * Cancels unpaid orders whose reservation window has ended and confirms any
 * Razorpay payment that was captured or authorized after the window closed.
 */
export async function reconcileExpiredOrders() {
  requireDbEnabled()
  await connectToDatabase()

  const now = new Date()
  const lockCutoff = new Date(now.getTime() - 2 * 60 * 1000)
  // Orders created before the prepaid expiry policy have no expiresAt.
  const prepaidLegacyCutoff = new Date(now.getTime() - getPrepaidOrderExpiryMs())

  const staleOrders = await OrderModel.find({
    status: 'pending',
    paymentStatus: { $in: ['pending', 'failed'] },
    $and: [
      {
        $or: [
          { expiresAt: { $lte: now } },
          {
            paymentMethod: 'prepaid-whatsapp',
            expiresAt: { $exists: false },
            createdAt: { $lte: prepaidLegacyCutoff },
          },
        ],
      },
      {
        $or: [
          { reconcileLockAt: { $exists: false } },
          { reconcileLockAt: { $lt: lockCutoff } },
        ],
      },
    ],
  })
    .sort({ expiresAt: 1 })
    .limit(RECONCILE_BATCH_SIZE)

  let reconciledPaid = 0
  let expiredCancelled = 0

  for (const order of staleOrders) {
    const claimed = await OrderModel.findOneAndUpdate(
      {
        _id: order._id,
        status: 'pending',
        $or: [
          { reconcileLockAt: { $exists: false } },
          { reconcileLockAt: { $lt: lockCutoff } },
        ],
      },
      { $set: { reconcileLockAt: now } },
    ).lean()
    if (!claimed) continue

    if (order.paymentMethod === 'razorpay' && isRazorpayEnabled()) {
      try {
        const paymentDocs = await PaymentModel.find({
          orderNumber: order.orderNumber,
          provider: 'razorpay',
        })
          .select('razorpayOrderId')
          .lean<Array<{ razorpayOrderId?: string }>>()
        const rzpOrderIds = Array.from(
          new Set(
            [order.razorpayOrderId, ...paymentDocs.map((p) => p.razorpayOrderId)].filter(
              (id): id is string => Boolean(id),
            ),
          ),
        )
        const expectedPaise = Math.round(
          (order.onlineAdvanceExpected ?? order.totalAmount ?? order.subtotal) * 100,
        )
        let capturedMatch: { rzpOrderId: string; payment: Awaited<ReturnType<typeof fetchRazorpayOrderPayments>>['items'][number] } | null = null
        for (const rzpOrderId of rzpOrderIds) {
          const res = await fetchRazorpayOrderPayments(rzpOrderId)
          const matching = res.items.filter(
            (p) =>
              p.amount === expectedPaise &&
              (!p.currency || p.currency.toUpperCase() === 'INR'),
          )
          const captured = matching.find((p) => p.status === 'captured')
          const authorized = captured ? null : matching.find((p) => p.status === 'authorized')
          let paidPayment = captured
          if (!paidPayment && authorized) {
            paidPayment = await ensureRazorpayPaymentCaptured(authorized)
          }
          if (paidPayment && paidPayment.status === 'captured') {
            capturedMatch = { rzpOrderId, payment: paidPayment }
            break
          }
        }
        if (capturedMatch) {
          await markOrderPaidIdempotently({
            orderNumber: order.orderNumber,
            razorpayOrderId: capturedMatch.rzpOrderId,
            razorpayPaymentId: capturedMatch.payment.id,
            method: capturedMatch.payment.method,
            rawPayload: capturedMatch.payment,
            actor: 'system:reconcile',
          })
          reconciledPaid += 1
          continue
        }
      } catch (err) {
        // Never cancel a Razorpay order we could not check. Release lock and retry on the next run.
        await OrderModel.updateOne(
          { _id: order._id },
          { $unset: { reconcileLockAt: 1 } },
        ).catch(() => null)
        console.warn(
          `[reconcile] Razorpay lookup failed for ${order.orderNumber}; will retry:`,
          err,
        )
        continue
      }
    }

    try {
      const outcome = await expireUnpaidOrder(String(order._id))
      if (outcome === 'cancelled') expiredCancelled += 1
    } finally {
      await OrderModel.updateOne(
        { _id: order._id },
        { $unset: { reconcileLockAt: 1 } },
      ).catch(() => null)
    }
  }

  return { scanned: staleOrders.length, reconciledPaid, expiredCancelled }
}

/**
 * Privileged admin action (Owner/Admin only) for Change Request #1:
 * Records an offline/direct handover collection against remaining order balance.
 * Never over-collects and never auto-marks balance received upon delivery.
 */
export async function recordOfflineBalanceCollection(params: {
  orderNumber: string
  amount: number
  method: 'cash-at-handover' | 'upi-direct' | 'bank-transfer'
  referenceNumber?: string
  note?: string
  actorRole: string
  actorId: string
  ip?: string
}): Promise<Order> {
  requireDbEnabled()
  const parsed = offlineBalanceReceiptSchema.safeParse({
    orderNumber: params.orderNumber,
    amount: params.amount,
    method: params.method,
    referenceNumber: params.referenceNumber,
    note: params.note,
  })
  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message || 'Invalid offline balance receipt',
      400,
      'VALIDATION_ERROR',
    )
  }

  await connectToDatabase()
  const collectAmount = Math.round(parsed.data.amount)

  const existing = await OrderModel.findOne({ orderNumber: parsed.data.orderNumber }).lean()
  if (!existing) {
    throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND')
  }
  if (existing.status === 'cancelled' || existing.status === 'refunded') {
    throw new AppError(
      `Cannot collect balance on a ${existing.status} order.`,
      409,
      'INVALID_ORDER_STATE',
    )
  }
  if (!existing.isPartialPaymentOrder) {
    throw new AppError(
      'Delivery balance can be recorded only for partial-payment orders. Mark full prepaid orders as paid instead.',
      409,
      'NOT_PARTIAL_PAYMENT_ORDER',
    )
  }

  const totalAmount = existing.totalAmount ?? existing.subtotal
  const prevOnline = existing.onlinePaidAmount ?? (existing.paymentStatus === 'paid' && !existing.isPartialPaymentOrder ? totalAmount : 0)
  const prevOffline = existing.offlineCollectedAmount ?? 0
  const remaining = Math.max(0, totalAmount - (prevOnline + prevOffline))

  if (collectAmount > remaining) {
    throw new AppError(
      `Collection ₹${collectAmount} exceeds remaining balance ₹${remaining}.`,
      409,
      'EXCEEDS_BALANCE',
    )
  }

  const newOffline = prevOffline + collectAmount
  const newTotalCollected = prevOnline + newOffline
  const newOutstanding = Math.max(0, totalAmount - newTotalCollected)
  const newLedgerStatus = deriveLedgerStatus(totalAmount, newTotalCollected)

  const entry = {
    id: `off_${randomUUID().slice(0, 12)}`,
    source: 'manual-offline' as const,
    method: parsed.data.method,
    amount: collectAmount,
    referenceNumber: parsed.data.referenceNumber || '',
    note: parsed.data.note || '',
    collectedBy: params.actorId,
    collectedAt: new Date(),
  }

  // Conditional atomic guard preventing concurrent over-collection beyond totalAmount
  const updated = await OrderModel.findOneAndUpdate(
    {
      orderNumber: parsed.data.orderNumber,
      status: { $nin: ['cancelled', 'refunded'] },
      $expr: {
        $and: [
          {
            $lte: [
              {
                $add: [
                  { $ifNull: ['$onlinePaidAmount', 0] },
                  { $ifNull: ['$offlineCollectedAmount', 0] },
                  collectAmount,
                ],
              },
              { $ifNull: ['$totalAmount', '$subtotal'] },
            ],
          },
          {
            $eq: [{ $ifNull: ['$offlineCollectedAmount', 0] }, prevOffline],
          },
        ],
      },
    },
    {
      $set: {
        offlineCollectedAmount: newOffline,
        outstandingBalance: newOutstanding,
        paymentLedgerStatus: newLedgerStatus,
      },
      $push: {
        collectionEntries: entry,
        statusHistory: {
          status: existing.status,
          note: `Direct balance received: ₹${collectAmount} via ${parsed.data.method}${parsed.data.referenceNumber ? ` (Ref: ${parsed.data.referenceNumber})` : ''}`,
          updatedBy: params.actorId,
          updatedAt: new Date(),
        },
      },
    },
    { returnDocument: 'after' },
  )

  if (!updated) {
    throw new AppError(
      'Balance changed concurrently; refresh and recheck remaining amount.',
      409,
      'CONCURRENT_BALANCE_UPDATE',
    )
  }

  await logAdminAction({
    action: 'order.balance_collected',
    entityType: 'order',
    entityId: parsed.data.orderNumber,
    actorRole: params.actorRole,
    actorId: params.actorId,
    ip: params.ip,
    metadata: {
      amount: collectAmount,
      method: parsed.data.method,
      newLedgerStatus,
      newOutstanding,
    },
    summary: `Recorded ₹${collectAmount} direct handover receipt for #${parsed.data.orderNumber} (Balance: ₹${newOutstanding})`,
  })

  return toOrder(updated.toObject() as unknown as Parameters<typeof toOrder>[0])
}
