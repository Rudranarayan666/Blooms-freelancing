import { createHash } from 'crypto'
import { isDbEnabled, isShiprocketEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import {
  OrderModel,
  ProductModel,
  ShipmentModel,
  WebhookEventModel,
} from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'
import { logAdminAction } from '@/backend/admin/audit-service'
import { getOrderByNumberForCustomer } from '@/backend/orders/order-service'
import { detectShippingZone, getLiveSiteSettings, getSiteSettings } from '@/backend/catalog/pricing-service'
import { isSafeExternalHttpsUrl } from '@/backend/validation/schemas'
import { canTransitionOrderStatus } from '@/shared/types/order'
import {
  assignShiprocketAwb,
  cancelShiprocketOrders,
  checkCourierServiceability,
  createShiprocketAdhocOrder,
  generateShiprocketLabel,
  trackShiprocketByAwb,
  verifyShiprocketWebhookToken,
} from '@/backend/shipping/shiprocket'
import type { OrderStatus, ShipmentStatus } from '@/shared/types/order'
import type { ShipmentRecord, ShipmentTrackingEvent } from '@/shared/types/commerce'

const STUDIO_PICKUP_PINCODE = process.env.SHIPROCKET_PICKUP_PINCODE?.trim() || '400612'
const DEFAULT_PICKUP_LOCATION = process.env.SHIPROCKET_PICKUP_LOCATION?.trim() || 'Primary'

function requireDb() {
  if (!isDbEnabled()) {
    throw new AppError('Database is not connected.', 503, 'DB_DISABLED')
  }
}

function toShipmentRecord(doc: Record<string, unknown>): ShipmentRecord {
  const events = Array.isArray(doc.trackingEvents) ? doc.trackingEvents : []
  return {
    orderNumber: String(doc.orderNumber),
    provider: 'shiprocket',
    ...(typeof doc.shiprocketOrderId === 'number' ? { shiprocketOrderId: doc.shiprocketOrderId } : {}),
    ...(typeof doc.shipmentId === 'number' ? { shipmentId: doc.shipmentId } : {}),
    ...(typeof doc.awbCode === 'string' && doc.awbCode ? { awbCode: doc.awbCode } : {}),
    ...(typeof doc.courierCompanyId === 'number' ? { courierCompanyId: doc.courierCompanyId } : {}),
    ...(typeof doc.courierName === 'string' && doc.courierName ? { courierName: doc.courierName } : {}),
    ...(typeof doc.labelUrl === 'string' && doc.labelUrl ? { labelUrl: doc.labelUrl } : {}),
    ...(typeof doc.manifestUrl === 'string' && doc.manifestUrl ? { manifestUrl: doc.manifestUrl } : {}),
    ...(typeof doc.trackingUrl === 'string' && doc.trackingUrl ? { trackingUrl: doc.trackingUrl } : {}),
    status: String(doc.status || 'pending-approval'),
    pickupLocation: String(doc.pickupLocation || DEFAULT_PICKUP_LOCATION),
    weightGrams: Number(doc.weightGrams || 500),
    ...(doc.approvedByAdminAt
      ? { approvedByAdminAt: new Date(doc.approvedByAdminAt as string | Date).toISOString() }
      : {}),
    ...(doc.lastSyncedAt
      ? { lastSyncedAt: new Date(doc.lastSyncedAt as string | Date).toISOString() }
      : {}),
    ...(typeof doc.lastError === 'string' && doc.lastError ? { lastError: doc.lastError } : {}),
    trackingEvents: events.map((ev: Record<string, unknown>) => ({
      date: String(ev.date || ''),
      activity: String(ev.activity || ''),
      location: String(ev.location || ''),
      status: String(ev.status || ''),
    })),
    createdAt: new Date((doc.createdAt as string | Date) || Date.now()).toISOString(),
    updatedAt: new Date((doc.updatedAt as string | Date) || Date.now()).toISOString(),
  }
}

export function mapShiprocketStatus(rawStatus: string): {
  shipmentStatus: ShipmentStatus
  orderStatus?: OrderStatus
} {
  const s = rawStatus.trim().toUpperCase()
  if (s.includes('DELIVERED') && !s.includes('RTO')) {
    return { shipmentStatus: 'delivered', orderStatus: 'delivered' }
  }
  if (s.includes('OUT FOR DELIVERY')) {
    return { shipmentStatus: 'out-for-delivery', orderStatus: 'out-for-delivery' }
  }
  if (s.includes('RTO')) {
    return { shipmentStatus: 'rto' }
  }
  if (s.includes('CANCEL')) {
    return { shipmentStatus: 'cancelled' }
  }
  if (s.includes('PICKED UP') || s.includes('PICKUP')) {
    return { shipmentStatus: 'picked-up', orderStatus: 'out-for-delivery' }
  }
  if (s.includes('IN TRANSIT') || s.includes('SHIPPED') || s.includes('DISPATCH')) {
    return { shipmentStatus: 'in-transit', orderStatus: 'out-for-delivery' }
  }
  return { shipmentStatus: 'awb-assigned' }
}

export async function approveOrderForDispatch(orderNumber: string, ip?: string) {
  requireDb()
  await connectToDatabase()

  const order = await OrderModel.findOne({ orderNumber })
  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND')
  }
  if (order.status === 'cancelled' || order.status === 'refunded') {
    throw new AppError(`Cannot approve dispatch for ${order.status} order.`, 409, 'INVALID_ORDER_STATE')
  }
  if (order.paymentStatus !== 'paid') {
    throw new AppError(
      'Order payment must be captured before approving dispatch.',
      409,
      'PAYMENT_REQUIRED',
    )
  }

  const now = new Date()
  const needsPendingStatus =
    order.shipmentStatus === 'not-created' || order.shipmentStatus === 'pending-approval'
  order.dispatchApproved = true
  order.dispatchApprovedAt = order.dispatchApprovedAt ?? now
  if (order.shipmentStatus === 'not-created') {
    order.shipmentStatus = 'pending-approval'
  }
  if (order.status === 'pending' || order.status === 'confirmed' || order.status === 'preparing') {
    order.status = 'ready-for-dispatch'
    order.statusHistory.push({
      status: 'ready-for-dispatch',
      note: 'Admin approved order for shipping dispatch',
      updatedBy: 'admin',
      updatedAt: now,
    })
  }
  await order.save()

  const shipment = await ShipmentModel.findOneAndUpdate(
    { orderNumber },
    {
      $setOnInsert: {
        orderNumber,
        provider: 'shiprocket',
        pickupLocation: DEFAULT_PICKUP_LOCATION,
        weightGrams: 500,
      },
      $set: {
        approvedByAdminAt: now,
        ...(needsPendingStatus ? { status: 'pending-approval' } : {}),
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean()

  await logAdminAction({
    action: 'shipping.approve_dispatch',
    entityType: 'order',
    entityId: orderNumber,
    summary: `Approved manual dispatch for order #${orderNumber}`,
    ip,
  })

  return toShipmentRecord(shipment as unknown as Record<string, unknown>)
}

export async function createAndDispatchShiprocketShipment(params: {
  orderNumber: string
  courierCompanyId?: number
  pickupLocation?: string
  ip?: string
}): Promise<ShipmentRecord> {
  requireDb()
  if (!isShiprocketEnabled()) {
    throw new AppError('Shiprocket credentials are not configured.', 503, 'SHIPROCKET_NOT_CONFIGURED')
  }
  await connectToDatabase()

  const { orderNumber } = params
  const order = await OrderModel.findOne({ orderNumber })
  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND')
  }
  if (!order.dispatchApproved) {
    throw new AppError(
      'Manual dispatch approval is required before creating a Shiprocket shipment.',
      409,
      'DISPATCH_NOT_APPROVED',
    )
  }
  if (order.paymentStatus !== 'paid') {
    throw new AppError('Unpaid orders cannot be dispatched.', 409, 'ORDER_NOT_PAID')
  }
  if (order.status === 'cancelled' || order.status === 'refunded') {
    throw new AppError(`Cannot dispatch a ${order.status} order.`, 409, 'INVALID_ORDER_STATE')
  }

  const slugs = order.items.map((i) => i.slug)
  const productDocs = await ProductModel.find({ slug: { $in: slugs } })
    .select('slug sku weightGrams dimensionsCm')
    .lean()
  const bySlug = new Map(productDocs.map((p) => [p.slug, p]))

  let totalWeightGrams = 0
  let maxL = 20
  let maxB = 20
  let sumH = 0
  for (const item of order.items) {
    const prod = bySlug.get(item.slug)
    const w = prod?.weightGrams ?? 500
    totalWeightGrams += w * item.quantity
    maxL = Math.max(maxL, prod?.dimensionsCm?.length ?? 20)
    maxB = Math.max(maxB, prod?.dimensionsCm?.breadth ?? 20)
    sumH += (prod?.dimensionsCm?.height ?? 15) * Math.min(3, item.quantity)
  }
  totalWeightGrams = Math.max(250, totalWeightGrams)
  const pickupLocation = params.pickupLocation?.trim() || DEFAULT_PICKUP_LOCATION

  const now = new Date()
  const staleDispatchCutoff = new Date(now.getTime() - 2 * 60 * 1000)

  // Ensure row exists first, then claim atomic dispatch lock
  let shipmentDoc = await ShipmentModel.findOne({ orderNumber })
  if (!shipmentDoc) {
    try {
      shipmentDoc = await ShipmentModel.create({
        orderNumber,
        provider: 'shiprocket',
        status: 'pending-approval',
        pickupLocation,
        weightGrams: totalWeightGrams,
        dimensionsCm: { length: maxL, breadth: maxB, height: Math.max(15, sumH) },
        approvedByAdminAt: order.dispatchApprovedAt ?? now,
      })
    } catch (createErr: unknown) {
      if ((createErr as { code?: number } | null)?.code !== 11000) throw createErr
      shipmentDoc = await ShipmentModel.findOne({ orderNumber })
    }
  }
  if (!shipmentDoc) {
    throw new AppError('Could not initialize shipment record.', 500, 'SHIPMENT_INIT_ERROR')
  }
  if (shipmentDoc.status === 'cancelled') {
    throw new AppError('Cannot re-dispatch a cancelled shipment.', 409, 'SHIPMENT_CANCELLED')
  }
  if (shipmentDoc.status === 'delivered') {
    throw new AppError('Shipment is already delivered.', 409, 'SHIPMENT_DELIVERED')
  }

  const lockedShipment = await ShipmentModel.findOneAndUpdate(
    {
      _id: shipmentDoc._id,
      status: { $nin: ['cancelled', 'delivered'] },
      $or: [
        { dispatchInProgress: { $ne: true } },
        { dispatchLockAt: { $lt: staleDispatchCutoff } },
      ],
    },
    { $set: { dispatchInProgress: true, dispatchLockAt: now } },
    { returnDocument: 'after' },
  )
  if (!lockedShipment) {
    throw new AppError('Shipment dispatch is already in progress.', 409, 'DISPATCH_IN_PROGRESS')
  }
  shipmentDoc = lockedShipment

  try {
    if (!shipmentDoc.shiprocketOrderId || !shipmentDoc.shipmentId) {
      const cleanPhone = (order.customer?.phone || '7208912982').replace(/\D/g, '').slice(-10)
      const fullName = (order.customer?.name || 'Bloom Blossom Customer').trim()
      const [firstName, ...restName] = fullName.split(/\s+/)
      const settings = await getLiveSiteSettings()

      const created = await createShiprocketAdhocOrder({
        order_id: order.orderNumber,
        order_date: new Date(order.createdAt ?? Date.now()).toISOString().slice(0, 16).replace('T', ' '),
        pickup_location: pickupLocation,
        billing_customer_name: firstName || 'Customer',
        billing_last_name: restName.join(' ') || undefined,
        billing_address: [order.customer?.address, order.customer?.landmark]
          .filter(Boolean)
          .join(', '),
        billing_city: order.customer?.city || 'Thane',
        billing_pincode: order.customer?.pincode || '400612',
        billing_state: order.customer?.state || 'Maharashtra',
        billing_country: 'India',
        billing_email: settings.contactEmail,
        billing_phone: cleanPhone || '7208912982',
        shipping_is_billing: true,
        order_items: order.items.map((item) => ({
          name: item.name.slice(0, 100),
          sku: bySlug.get(item.slug)?.sku || item.slug,
          units: item.quantity,
          selling_price: item.price,
        })),
        payment_method: 'Prepaid',
        sub_total: order.totalAmount ?? order.subtotal,
        length: maxL,
        breadth: maxB,
        height: Math.max(15, sumH),
        weight: Number((totalWeightGrams / 1000).toFixed(2)),
      })

      shipmentDoc.shiprocketOrderId = created.order_id
      shipmentDoc.shipmentId = created.shipment_id
      shipmentDoc.status = 'created'
      shipmentDoc.lastError = ''
      await shipmentDoc.save()

      order.shipmentStatus = 'created'
      await order.save()
    }

    if (!shipmentDoc.awbCode && shipmentDoc.shipmentId) {
      const awb = await assignShiprocketAwb({
        shipmentId: shipmentDoc.shipmentId,
        courierId: params.courierCompanyId,
      })

      shipmentDoc.awbCode = awb.awbCode
      shipmentDoc.courierCompanyId = awb.courierCompanyId
      shipmentDoc.courierName = awb.courierName
      shipmentDoc.trackingUrl = `https://shiprocket.co/tracking/${awb.awbCode}`
      shipmentDoc.status = 'awb-assigned'
      shipmentDoc.lastError = ''

      const labelUrl = await generateShiprocketLabel([shipmentDoc.shipmentId]).catch(() => undefined)
      if (labelUrl) shipmentDoc.labelUrl = labelUrl
      await shipmentDoc.save()

      order.shipmentStatus = 'awb-assigned'
      order.awbCode = awb.awbCode
      order.courierName = awb.courierName
      order.trackingUrl = shipmentDoc.trackingUrl
      order.statusHistory.push({
        status: order.status,
        note: `Shiprocket AWB assigned: ${awb.awbCode} (${awb.courierName || 'Courier'})`,
        updatedBy: 'admin',
        updatedAt: new Date(),
      })
      await order.save()
    }

    await logAdminAction({
      action: 'shipping.dispatch_shiprocket',
      entityType: 'shipment',
      entityId: orderNumber,
      summary: `Dispatched order #${orderNumber} via Shiprocket (AWB: ${shipmentDoc.awbCode || 'pending'})`,
      ip: params.ip,
    })

    return toShipmentRecord(shipmentDoc.toObject() as unknown as Record<string, unknown>)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Shiprocket dispatch failed'
    shipmentDoc.lastError = msg
    if (shipmentDoc.status === 'pending-approval') {
      shipmentDoc.status = 'failed'
    }
    await shipmentDoc.save()
    throw err
  } finally {
    await ShipmentModel.updateOne(
      { _id: shipmentDoc._id },
      { $set: { dispatchInProgress: false }, $unset: { dispatchLockAt: 1 } },
    ).catch(() => null)
  }
}

const ORDER_SHIPPING_RANK: Partial<Record<OrderStatus, number>> = {
  pending: 0,
  'sent-via-whatsapp': 0,
  confirmed: 1,
  preparing: 2,
  'ready-for-dispatch': 3,
  'out-for-delivery': 4,
  delivered: 5,
}

function canAdvanceOrderFromCarrier(current: OrderStatus, target: OrderStatus): boolean {
  if (current === target) return false
  if (current === 'cancelled' || current === 'refunded' || current === 'delivered') return false
  const curRank = ORDER_SHIPPING_RANK[current]
  const nextRank = ORDER_SHIPPING_RANK[target]
  if (typeof curRank === 'number' && typeof nextRank === 'number') {
    return nextRank > curRank
  }
  return canTransitionOrderStatus(current, target)
}

export async function syncShipmentTracking(orderNumber: string): Promise<ShipmentRecord> {
  requireDb()
  await connectToDatabase()

  const shipmentDoc = await ShipmentModel.findOne({ orderNumber })
  if (!shipmentDoc || !shipmentDoc.awbCode) {
    throw new AppError('No AWB assigned for this order yet.', 404, 'AWB_NOT_FOUND')
  }

  const res = await trackShiprocketByAwb(shipmentDoc.awbCode)
  const track = res.tracking_data
  const current = track?.shipment_track?.[0]
  const rawStatus = current?.current_status || shipmentDoc.status
  const mapped = mapShiprocketStatus(rawStatus)

  const events: ShipmentTrackingEvent[] = (track?.shipment_track_activities ?? []).map((a) => ({
    date: String(a.date || ''),
    activity: String(a.activity || ''),
    location: String(a.location || ''),
    status: String(a.status || ''),
  }))

  if (shipmentDoc.status !== 'delivered') {
    shipmentDoc.status = mapped.shipmentStatus
  }
  shipmentDoc.set('trackingEvents', events)
  if (track?.track_url && isSafeExternalHttpsUrl(track.track_url)) {
    shipmentDoc.trackingUrl = track.track_url.trim()
  }
  if (current?.courier_name) shipmentDoc.courierName = current.courier_name
  shipmentDoc.lastSyncedAt = new Date()
  shipmentDoc.lastError = ''
  await shipmentDoc.save()

  const order = await OrderModel.findOne({ orderNumber })
  if (order) {
    if (order.shipmentStatus !== 'delivered') {
      order.shipmentStatus = mapped.shipmentStatus
    }
    if (shipmentDoc.trackingUrl) order.trackingUrl = shipmentDoc.trackingUrl
    const currentOrderStatus = (order.status ?? 'pending') as OrderStatus
    if (
      mapped.orderStatus &&
      order.paymentStatus === 'paid' &&
      canAdvanceOrderFromCarrier(currentOrderStatus, mapped.orderStatus)
    ) {
      order.status = mapped.orderStatus
      order.statusHistory.push({
        status: mapped.orderStatus,
        note: `Shiprocket tracking synced: ${rawStatus}`,
        updatedBy: 'shiprocket:sync',
        updatedAt: new Date(),
      })
    }
    await order.save()
  }

  return toShipmentRecord(shipmentDoc.toObject() as unknown as Record<string, unknown>)
}

export async function processShiprocketWebhook(params: {
  rawBody: string
  tokenHeader: string | null
}): Promise<{ duplicate: boolean; handled: boolean; status?: string }> {
  requireDb()

  if (!verifyShiprocketWebhookToken(params.tokenHeader)) {
    throw new AppError('Invalid Shiprocket webhook token.', 401, 'INVALID_WEBHOOK_TOKEN')
  }

  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(params.rawBody) as Record<string, unknown>
  } catch {
    throw new AppError('Invalid JSON payload.', 400, 'INVALID_JSON')
  }

  const awb = String(payload.awb || '')
  const orderId = String(payload.order_id || '')
  const currentStatus = String(payload.current_status || payload.shipment_status || '')
  const eventTime = String(payload.current_timestamp || payload.etd || '')
  const eventId =
    String(payload.event_id || '') ||
    createHash('sha256')
      .update(`${awb}:${orderId}:${currentStatus}:${eventTime}:${params.rawBody}`)
      .digest('hex')

  await connectToDatabase()

  // Atomic deduplication gate with reclaim of failed or stale (>5m) processing events.
  const staleProcessingCutoff = new Date(Date.now() - 5 * 60 * 1000)
  try {
    await WebhookEventModel.create({
      provider: 'shiprocket',
      eventId,
      eventType: currentStatus || 'tracking_update',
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
          provider: 'shiprocket',
          eventId,
          $or: [
            { status: 'failed' },
            { status: 'processing', processedAt: { $lt: staleProcessingCutoff } },
          ],
        },
        { $set: { status: 'processing', error: '', processedAt: new Date() } },
      ).lean()
      if (!reclaimed) {
        return { duplicate: true, handled: false }
      }
    } else {
      throw err
    }
  }

  const shipment = await ShipmentModel.findOne(
    awb ? { awbCode: awb } : { orderNumber: orderId },
  )
  if (!shipment) {
    await WebhookEventModel.updateOne(
      { provider: 'shiprocket', eventId },
      { $set: { status: 'ignored', processedAt: new Date(), error: 'Matching shipment not found' } },
    )
    return { duplicate: false, handled: false }
  }

  const mapped = mapShiprocketStatus(currentStatus)
  const scans = Array.isArray(payload.scans)
    ? (payload.scans as Array<Record<string, unknown>>).map((s) => ({
        date: String(s.date || ''),
        activity: String(s.activity || s['sr-status-label'] || ''),
        location: String(s.location || ''),
        status: String(s['sr-status'] || s.status || ''),
      }))
    : undefined

  if (shipment.status !== 'delivered') {
    shipment.status = mapped.shipmentStatus
  }
  if (scans?.length) shipment.set('trackingEvents', scans)
  shipment.lastSyncedAt = new Date()
  await shipment.save()

  const order = await OrderModel.findOne({ orderNumber: shipment.orderNumber })
  if (order) {
    if (order.shipmentStatus !== 'delivered') {
      order.shipmentStatus = mapped.shipmentStatus
    }
    const currentOrderStatus = (order.status ?? 'pending') as OrderStatus
    if (
      mapped.orderStatus &&
      order.paymentStatus === 'paid' &&
      canAdvanceOrderFromCarrier(currentOrderStatus, mapped.orderStatus)
    ) {
      order.status = mapped.orderStatus
      order.statusHistory.push({
        status: mapped.orderStatus,
        note: `Shiprocket webhook: ${currentStatus}`,
        updatedBy: 'shiprocket:webhook',
        updatedAt: new Date(),
      })
    }
    await order.save()
  }

  await WebhookEventModel.updateOne(
    { provider: 'shiprocket', eventId },
    { $set: { status: 'processed', processedAt: new Date(), error: '' } },
  ).catch(() => null)

  return { duplicate: false, handled: true, status: mapped.shipmentStatus }
}

export async function cancelOrderShipment(orderNumber: string, ip?: string) {
  requireDb()
  await connectToDatabase()

  const shipment = await ShipmentModel.findOne({ orderNumber })
  if (!shipment) {
    throw new AppError('No shipment record found for this order.', 404, 'SHIPMENT_NOT_FOUND')
  }
  if (shipment.status === 'delivered') {
    throw new AppError('Cannot cancel a shipment that is already delivered.', 409, 'SHIPMENT_DELIVERED')
  }

  if (shipment.shiprocketOrderId && isShiprocketEnabled()) {
    await cancelShiprocketOrders([shipment.shiprocketOrderId])
  }

  shipment.status = 'cancelled'
  await shipment.save()

  await OrderModel.updateOne(
    { orderNumber },
    { $set: { shipmentStatus: 'cancelled' } },
  )

  await logAdminAction({
    action: 'shipping.cancel',
    entityType: 'shipment',
    entityId: orderNumber,
    summary: `Cancelled shipment for order #${orderNumber}`,
    ip,
  })

  return toShipmentRecord(shipment.toObject() as unknown as Record<string, unknown>)
}

export async function getCustomerOrderTracking(
  orderNumber: string,
  uid: string,
  phone?: string | null,
) {
  const order = await getOrderByNumberForCustomer(orderNumber, uid, phone)
  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND')
  }

  let shipment: ShipmentRecord | null = null
  if (isDbEnabled()) {
    await connectToDatabase()
    const doc = await ShipmentModel.findOne({ orderNumber }).select('-__v').lean()
    if (doc) {
      shipment = toShipmentRecord(doc as unknown as Record<string, unknown>)
    }
  }

  return {
    orderNumber: order.orderNumber,
    orderStatus: order.status,
    paymentStatus: order.paymentStatus,
    shippingZone: order.shippingZone,
    shipmentStatus: order.shipmentStatus ?? 'not-created',
    awbCode: shipment?.awbCode ?? order.awbCode,
    courierName: shipment?.courierName ?? order.courierName,
    trackingUrl: shipment?.trackingUrl ?? order.trackingUrl,
    trackingEvents: shipment?.trackingEvents ?? [],
    statusHistory: order.statusHistory ?? [],
  }
}

const SERVICEABILITY_CACHE_TTL_MS = 10 * 60 * 1000
const SERVICEABILITY_CACHE_MAX = 500
const serviceabilityCache = new Map<
  string,
  { expiresAt: number; live: Awaited<ReturnType<typeof checkCourierServiceability>> }
>()

export async function checkDeliveryServiceability(pincode: string, weightGrams = 500) {
  const settings = await getSiteSettings()
  const zone = detectShippingZone(pincode, settings)

  if (!isShiprocketEnabled()) {
    return {
      pincode,
      zone,
      freshFlowersAvailable: zone === 'local-mumbai-thane',
      panIndiaAvailable: true,
      serviceable: true,
      estimatedDays: zone === 'local-mumbai-thane' ? '1–2 days' : '3–7 working days',
      shippingFee:
        zone === 'local-mumbai-thane' ? settings.localShippingFee : settings.panIndiaShippingFee,
      freeShippingThreshold:
        zone === 'local-mumbai-thane'
          ? settings.freeShippingThresholdLocal
          : settings.freeShippingThresholdPanIndia,
      couriers: [],
    }
  }

  const weightKg = Number((weightGrams / 1000).toFixed(2))
  const cacheKey = `${STUDIO_PICKUP_PINCODE}:${pincode}:${weightKg}`
  const now = Date.now()
  const cached = serviceabilityCache.get(cacheKey)
  let live: Awaited<ReturnType<typeof checkCourierServiceability>>
  if (cached && cached.expiresAt > now) {
    live = cached.live
  } else {
    live = await checkCourierServiceability({
      pickupPincode: STUDIO_PICKUP_PINCODE,
      deliveryPincode: pincode,
      weightKg,
    })
    if (serviceabilityCache.size >= SERVICEABILITY_CACHE_MAX) {
      const oldest = serviceabilityCache.keys().next().value
      if (oldest) serviceabilityCache.delete(oldest)
    }
    serviceabilityCache.set(cacheKey, { expiresAt: now + SERVICEABILITY_CACHE_TTL_MS, live })
  }

  return {
    pincode,
    zone,
    freshFlowersAvailable: zone === 'local-mumbai-thane',
    panIndiaAvailable: live.serviceable,
    serviceable: zone === 'local-mumbai-thane' || live.serviceable,
    estimatedDays:
      live.couriers[0]?.estimated_delivery_days ||
      (zone === 'local-mumbai-thane' ? '1–2 days' : '3–7 working days'),
    shippingFee:
      zone === 'local-mumbai-thane' ? settings.localShippingFee : settings.panIndiaShippingFee,
    freeShippingThreshold:
      zone === 'local-mumbai-thane'
        ? settings.freeShippingThresholdLocal
        : settings.freeShippingThresholdPanIndia,
    couriers: live.couriers.slice(0, 5).map((c) => ({
      id: c.courier_company_id,
      name: c.courier_name,
      rate: c.rate,
      etd: c.etd,
    })),
  }
}

export async function getAllShipments(limit = 100): Promise<ShipmentRecord[]> {
  if (!isDbEnabled()) return []
  await connectToDatabase()
  const docs = await ShipmentModel.find()
    .select('-__v')
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean()
  return docs.map((d) => toShipmentRecord(d as unknown as Record<string, unknown>))
}
