import 'server-only'
import { createHash } from 'crypto'
import { isDbEnabled, isProduction, isRazorpayEnabled } from '@/backend/config/env'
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
import { incrementCouponUsage } from '@/backend/catalog/pricing-service'
import { logAdminAction } from '@/backend/admin/audit-service'
import {
  createRazorpayOrder,
  fetchRazorpayOrderPayments,
  fetchRazorpayPayment,
  getRazorpayKeyId,
  refundRazorpayPayment,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '@/backend/payment/razorpay'
import type { CartSyncItem } from '@/shared/types/commerce'
import type { Order, OrderPersonalisation, PaymentMethod, SubstitutionPreference } from '@/shared/types/order'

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

async function assertCustomerNotBlocked(uid: string) {
  if (!isDbEnabled()) return
  await connectToDatabase()
  const customer = await UserModel.findOne({ uid }).select('isBlocked').lean<{ isBlocked?: boolean }>()
  if (customer?.isBlocked) {
    throw new AppError(
      'Your account is currently restricted. Please contact studio support.',
      403,
      'ACCOUNT_BLOCKED',
    )
  }
}

export async function createPrepaidOrderAndMaybeRazorpay(params: {
  uid: string
  phone: string | null
  items: CartSyncItem[]
  customer: {
    name: string
    address: string
    landmark?: string
    city: string
    state?: string
    pincode: string
    notes?: string
  }
  couponCode?: string
  idempotencyKey?: string
  personalisation?: OrderPersonalisation
  substitutionPreference?: SubstitutionPreference
  requestedPaymentMethod?: string
}): Promise<CheckoutResult> {
  if (isProduction() && !isDbEnabled()) {
    throw new AppError('Order service unavailable', 503, 'DB_DISABLED')
  }

  await assertCustomerNotBlocked(params.uid)

  const razorpayConfigured = isRazorpayEnabled()
  if (params.requestedPaymentMethod === 'razorpay' && !razorpayConfigured) {
    throw new AppError('Razorpay payments are not configured yet.', 503, 'RAZORPAY_NOT_CONFIGURED')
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
      const razorpayDetails =
        mapped.paymentMethod === 'razorpay' && mapped.razorpayOrderId && razorpayConfigured
          ? {
              keyId: getRazorpayKeyId(),
              orderId: mapped.razorpayOrderId,
              amountPaise: Math.round((mapped.totalAmount ?? mapped.subtotal) * 100),
              currency: 'INR' as const,
            }
          : null
      return { orderNumber: mapped.orderNumber, order: mapped, razorpay: razorpayDetails }
    }
  }

  if (isDbEnabled()) {
    await connectToDatabase()
    const recentPendingCount = await OrderModel.countDocuments({
      'customer.uid': params.uid,
      status: 'pending',
      paymentStatus: 'pending',
      createdAt: { $gte: new Date(Date.now() - 30 * 60 * 1000) },
    })
    if (recentPendingCount >= 5) {
      throw new AppError(
        'You have several pending unpaid orders. Please complete one or wait a few minutes before placing another order.',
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
  })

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
      shippingZone: quote.shippingZone,
      ...(params.personalisation ? { personalisation: params.personalisation } : {}),
      ...(params.substitutionPreference ? { substitutionPreference: params.substitutionPreference } : {}),
      status: 'pending',
      createdAt: new Date().toISOString(),
    }
    return { orderNumber, order: simulated, razorpay: null }
  }

  const orderNumber = generateOrderNumber()
  const expiresAt =
    paymentMethod === 'razorpay' ? new Date(Date.now() + 30 * 60 * 1000) : undefined

  let reservedStockSnapshot: Array<{ slug: string; quantity: number }> = []
  const createdOrder = await withOptionalTransaction(async (session) => {
    const reserved = await reserveStockBatch(quote.stockRequirements, session)
    reservedStockSnapshot = reserved
    const doc = new OrderModel({
      orderNumber,
      items: quote.items.map((it) => ({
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
      })),
      subtotal: quote.subtotal,
      discountAmount: quote.discountAmount,
      shippingFee: quote.shippingFee,
      totalAmount: quote.totalAmount,
      couponCode: quote.couponCode ?? '',
      currency: 'INR',
      customer: {
        ...params.customer,
        phone: params.phone ?? undefined,
        uid: params.uid,
      },
      paymentMethod,
      paymentStatus: 'pending',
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

  await upsertCustomerAddress(params.uid, params.phone, params.customer.name, {
    address: params.customer.address,
    landmark: params.customer.landmark,
    city: params.customer.city,
    state: params.customer.state,
    pincode: params.customer.pincode,
  })

  if (paymentMethod !== 'razorpay') {
    if (createdOrder.couponCode) {
      await incrementCouponUsage(createdOrder.couponCode).catch((err) => {
        console.warn('[payments] coupon usage increment warning:', err)
      })
    }
    await clearCustomerCart(params.uid).catch(() => null)
    return { orderNumber: createdOrder.orderNumber, order: createdOrder, razorpay: null }
  }

  const amountPaise = Math.round(quote.totalAmount * 100)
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

    await Promise.all([
      OrderModel.updateOne(
        { orderNumber: createdOrder.orderNumber },
        { $set: { razorpayOrderId: rzpOrder.id } },
      ),
      PaymentModel.create({
        orderNumber: createdOrder.orderNumber,
        uid: params.uid,
        provider: 'razorpay',
        razorpayOrderId: rzpOrder.id,
        amount: quote.totalAmount,
        amountPaise,
        currency: 'INR',
        status: 'created',
        rawPayload: rzpOrder,
      }),
    ])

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
    // Compensate inventory if Razorpay order creation failed
    if (reservedStockSnapshot.length > 0) {
      await releaseStockBatch(reservedStockSnapshot, undefined, true).catch((releaseErr) => {
        console.error('[payments] failed to release stock after Razorpay error:', releaseErr)
      })
    }
    await OrderModel.updateOne(
      { orderNumber: createdOrder.orderNumber },
      {
        $set: {
          status: 'cancelled',
          paymentStatus: 'failed',
          inventoryReserved: false,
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
  await assertCustomerNotBlocked(params.uid)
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

  const totalAmount = order.totalAmount ?? order.subtotal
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
    return {
      order: toOrder(existing.toObject() as unknown as Parameters<typeof toOrder>[0]),
      alreadyPaid: true,
    }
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
        razorpayOrderId: params.razorpayOrderId,
        razorpayPaymentId: params.razorpayPaymentId,
        paidAt: new Date(),
        ...(existing.status === 'pending' || existing.status === 'sent-via-whatsapp'
          ? { status: 'confirmed' }
          : {}),
      },
      $unset: { expiresAt: 1 },
      $push: {
        statusHistory: {
          status:
            existing.status === 'pending' || existing.status === 'sent-via-whatsapp'
              ? 'confirmed'
              : existing.status,
          note:
            existing.status === 'cancelled'
              ? `Late Razorpay capture (${params.razorpayPaymentId}) on expired/cancelled order — verify stock or refund`
              : `Razorpay payment captured (${params.razorpayPaymentId})`,
          updatedBy: params.actor,
          updatedAt: new Date(),
        },
      },
    },
    { returnDocument: 'after' },
  )

  if (!updated) {
    const fresh = await OrderModel.findOne({ orderNumber: params.orderNumber }).lean()
    return {
      order: toOrder(fresh as unknown as Parameters<typeof toOrder>[0]),
      alreadyPaid: true,
    }
  }

  await PaymentModel.findOneAndUpdate(
    { razorpayOrderId: params.razorpayOrderId },
    {
      $set: {
        orderNumber: updated.orderNumber,
        uid: updated.customer?.uid ?? '',
        razorpayPaymentId: params.razorpayPaymentId,
        method: params.method ?? '',
        status: 'captured',
        ...(params.rawPayload ? { rawPayload: params.rawPayload } : {}),
      },
    },
    { upsert: true },
  )

  if (updated.couponCode) {
    await incrementCouponUsage(updated.couponCode).catch((err) => {
      console.warn('[payments] coupon usage increment warning:', err)
    })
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
  const expectedPaise = Math.round((order.totalAmount ?? order.subtotal) * 100)
  if (
    payment.order_id !== params.razorpayOrderId ||
    payment.amount !== expectedPaise ||
    (payment.currency && payment.currency.toUpperCase() !== 'INR')
  ) {
    throw new AppError('Payment amount, currency, or order verification failed.', 400, 'PAYMENT_MISMATCH')
  }
  if (payment.status === 'authorized') {
    throw new AppError(
      'Payment is authorized and awaiting capture settlement. Order will confirm automatically once captured.',
      409,
      'PAYMENT_AWAITING_CAPTURE',
    )
  }
  if (payment.status !== 'captured') {
    throw new AppError(
      `Payment is in "${payment.status}" state and cannot be confirmed yet.`,
      409,
      'PAYMENT_NOT_CAPTURED',
    )
  }

  return markOrderPaidIdempotently({
    orderNumber: order.orderNumber,
    razorpayOrderId: params.razorpayOrderId,
    razorpayPaymentId: params.razorpayPaymentId,
    method: payment.method,
    rawPayload: payment,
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

  // Atomic deduplication gate (permits re-trying a previously 'failed' event)
  try {
    await WebhookEventModel.create({
      provider: 'razorpay',
      eventId,
      eventType: eventType || 'unknown',
      signatureValid: true,
      status: 'processed',
      payload,
    })
  } catch (err: unknown) {
    const code = (err as { code?: number } | null)?.code
    if (code === 11000) {
      const reclaimed = await WebhookEventModel.findOneAndUpdate(
        { provider: 'razorpay', eventId, status: 'failed' },
        { $set: { status: 'processed', error: '', processedAt: new Date() } },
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

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const rzpOrderId = String(paymentEntity?.order_id || orderEntity?.id || '')
      const rzpPaymentId = String(paymentEntity?.id || '')
      const amount = Number(paymentEntity?.amount ?? orderEntity?.amount_paid ?? 0)
      const method = String(paymentEntity?.method || '')

      const orderDoc = await OrderModel.findOne({ razorpayOrderId: rzpOrderId }).lean()
      if (orderDoc && rzpOrderId && rzpPaymentId) {
        const expectedPaise = Math.round((orderDoc.totalAmount ?? orderDoc.subtotal) * 100)
        if (amount === expectedPaise) {
          await markOrderPaidIdempotently({
            orderNumber: orderDoc.orderNumber,
            razorpayOrderId: rzpOrderId,
            razorpayPaymentId: rzpPaymentId,
            method,
            rawPayload: payload,
            actor: `razorpay:webhook:${eventType}`,
          })
        } else {
          await WebhookEventModel.updateOne(
            { provider: 'razorpay', eventId },
            { $set: { status: 'failed', error: `Amount mismatch: expected ${expectedPaise}, got ${amount}` } },
          )
        }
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
          { razorpayOrderId: rzpOrderId, status: { $ne: 'captured' } },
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
      return { duplicate: false, eventType, handled: true }
    }

    if (eventType === 'refund.created' || eventType === 'refund.processed') {
      const rzpPaymentId = String(refundEntity?.payment_id || '')
      const refundId = String(refundEntity?.id || '')
      const refundPaise = Number(refundEntity?.amount || 0)

      if (rzpPaymentId && refundId) {
        const payDoc = await PaymentModel.findOne({ razorpayPaymentId: rzpPaymentId })
        if (payDoc && !payDoc.refundIds.includes(refundId)) {
          const nextRefundedInr = payDoc.refundedAmount + Math.round(refundPaise / 100)
          const isFull = nextRefundedInr >= payDoc.amount
          payDoc.refundIds.push(refundId)
          payDoc.refundedAmount = nextRefundedInr
          payDoc.status = isFull ? 'refunded' : 'partially-refunded'
          await payDoc.save()

          const orderDoc = await OrderModel.findOne({ orderNumber: payDoc.orderNumber })
          if (orderDoc) {
            orderDoc.paymentStatus = isFull ? 'refunded' : 'partially-refunded'
            if (isFull) {
              if (orderDoc.inventoryReserved && orderDoc.status !== 'delivered') {
                const hasExact =
                  Array.isArray(orderDoc.reservedItems) && orderDoc.reservedItems.length > 0
                const releaseItems = hasExact
                  ? orderDoc.reservedItems.map((i) => ({ slug: i.slug, quantity: i.quantity }))
                  : extractOrderStockItems(orderDoc.items)
                await releaseStockBatch(releaseItems, undefined, hasExact)
                orderDoc.inventoryReserved = false
              }
              orderDoc.status = 'refunded'
            }
            orderDoc.statusHistory.push({
              status: orderDoc.status,
              note: `Razorpay webhook refund ${refundId} (₹${Math.round(refundPaise / 100)})`,
              updatedBy: 'razorpay:webhook',
              updatedAt: new Date(),
            })
            await orderDoc.save()
          }
        }
      }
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

  try {
    const remainingInr = Math.max(0, payment.amount - payment.refundedAmount)
    const refundInr = params.amountInr ?? remainingInr
    if (refundInr <= 0 || refundInr > remainingInr) {
      throw new AppError(
        `Refund amount must be between ₹1 and ₹${remainingInr}.`,
        400,
        'INVALID_REFUND_AMOUNT',
      )
    }

    const refundRes = await refundRazorpayPayment({
      paymentId: order.razorpayPaymentId,
      amountPaise: Math.round(refundInr * 100),
      notes: {
        orderNumber: order.orderNumber,
        reason: params.reason || 'Admin issued refund',
      },
    })

    if (!payment.refundIds.includes(refundRes.id)) {
      payment.refundIds.push(refundRes.id)
      payment.refundedAmount += refundInr
    }
    const isFull = payment.refundedAmount >= payment.amount
    payment.status = isFull ? 'refunded' : 'partially-refunded'
    payment.refundInProgress = false
    payment.refundLockAt = undefined
    await payment.save()

    order.paymentStatus = isFull ? 'refunded' : 'partially-refunded'
    if (isFull) {
      if (order.inventoryReserved && order.status !== 'delivered') {
        const hasExact = Array.isArray(order.reservedItems) && order.reservedItems.length > 0
        const releaseItems = hasExact
          ? order.reservedItems.map((i) => ({ slug: i.slug, quantity: i.quantity }))
          : extractOrderStockItems(order.items)
        await releaseStockBatch(releaseItems, undefined, hasExact)
        order.inventoryReserved = false
      }
      order.status = 'refunded'
    }
    order.statusHistory.push({
      status: order.status,
      note: `Refund ₹${refundInr} issued (${refundRes.id}): ${params.reason || 'Admin refund'}`,
      updatedBy: 'admin',
      updatedAt: new Date(),
    })
    await order.save()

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
      paymentStatus: order.paymentStatus,
      orderStatus: order.status,
    }
  } finally {
    await PaymentModel.updateOne(
      { razorpayPaymentId: order.razorpayPaymentId },
      { $set: { refundInProgress: false }, $unset: { refundLockAt: 1 } },
    ).catch(() => null)
  }
}

export async function reconcilePendingRazorpayOrders() {
  requireDbEnabled()
  await connectToDatabase()

  const now = new Date()
  const staleOrders = await OrderModel.find({
    paymentMethod: 'razorpay',
    paymentStatus: { $in: ['pending', 'failed'] },
    status: 'pending',
    expiresAt: { $lte: now },
  }).limit(50)

  let reconciledPaid = 0
  let expiredCancelled = 0

  for (const order of staleOrders) {
    if (order.razorpayOrderId && isRazorpayEnabled()) {
      try {
        const res = await fetchRazorpayOrderPayments(order.razorpayOrderId)
        const captured = res.items.find((p) => p.status === 'captured')
        if (captured) {
          await markOrderPaidIdempotently({
            orderNumber: order.orderNumber,
            razorpayOrderId: order.razorpayOrderId,
            razorpayPaymentId: captured.id,
            method: captured.method,
            rawPayload: captured,
            actor: 'system:reconcile',
          })
          reconciledPaid += 1
          continue
        }
      } catch (err) {
        console.warn(`[reconcile] Razorpay lookup failed for ${order.orderNumber}:`, err)
      }
    }

    if (order.inventoryReserved) {
      const hasExact = Array.isArray(order.reservedItems) && order.reservedItems.length > 0
      const releaseItems = hasExact
        ? order.reservedItems.map((i) => ({ slug: i.slug, quantity: i.quantity }))
        : extractOrderStockItems(order.items)
      await releaseStockBatch(releaseItems, undefined, hasExact)
      order.inventoryReserved = false
    }
    order.paymentStatus = 'failed'
    order.status = 'cancelled'
    order.expiresAt = undefined
    order.statusHistory.push({
      status: 'cancelled',
      note: 'Auto-cancelled after unpaid Razorpay window expired',
      updatedBy: 'system:reconcile',
      updatedAt: new Date(),
    })
    await order.save()
    expiredCancelled += 1
  }

  return { scanned: staleOrders.length, reconciledPaid, expiredCancelled }
}
