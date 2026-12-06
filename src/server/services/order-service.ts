import 'server-only'
import { connectToDatabase } from '@/server/database/mongodb'
import { OrderModel, UserModel } from '@/server/database/models'
import { isDbEnabled } from '@/config/env'
import {
  type Order,
  type OrderItem,
  type OrderStatus,
  type PaymentStatus,
  ORDER_STATUSES,
} from '@/types/order'

export type { Order, OrderItem, OrderStatus, PaymentStatus }
export { ORDER_STATUSES }

export type SavedAddress = {
  label?: string
  address: string
  city: string
  pincode: string
}

export type CustomerProfile = {
  name: string
  addresses: SavedAddress[]
}

type RawOrderDoc = {
  orderNumber: string
  items?: Array<{
    slug?: string | null
    name?: string | null
    price?: number | null
    quantity?: number | null
    image?: string | null
  }>
  subtotal?: number | null
  shippingFee?: number | null
  totalAmount?: number | null
  customer?: {
    name?: string | null
    phone?: string | null
    uid?: string | null
    address?: string | null
    city?: string | null
    pincode?: string | null
    notes?: string | null
  } | null
  paymentMethod?: string | null
  paymentStatus?: string | null
  razorpayOrderId?: string | null
  razorpayPaymentId?: string | null
  courierName?: string | null
  awbCode?: string | null
  trackingUrl?: string | null
  shiprocketOrderId?: string | null
  shiprocketShipmentId?: string | null
  trackingStatus?: string | null
  lastTrackedAt?: Date | string | null
  substitutionNote?: string | null
  status?: string | null
  createdAt?: Date | string | null
}

function toOrder(doc: RawOrderDoc): Order {
  const subtotal = Number(doc.subtotal ?? 0)
  const shippingFee = Number(doc.shippingFee ?? 0)
  const items: OrderItem[] = (doc.items ?? []).map((it) => ({
    slug: String(it.slug ?? ''),
    name: String(it.name ?? ''),
    price: Number(it.price ?? 0),
    quantity: Number(it.quantity ?? 0),
    ...(it.image ? { image: String(it.image) } : {}),
  }))
  const c = doc.customer ?? {}
  return {
    orderNumber: doc.orderNumber,
    items,
    subtotal,
    shippingFee,
    totalAmount: Number(doc.totalAmount ?? subtotal + shippingFee),
    customer: {
      ...(c.name ? { name: String(c.name) } : {}),
      ...(c.phone ? { phone: String(c.phone) } : {}),
      ...(c.uid ? { uid: String(c.uid) } : {}),
      ...(c.address ? { address: String(c.address) } : {}),
      ...(c.city ? { city: String(c.city) } : {}),
      ...(c.pincode ? { pincode: String(c.pincode) } : {}),
      ...(c.notes ? { notes: String(c.notes) } : {}),
    },
    paymentMethod: doc.paymentMethod ? String(doc.paymentMethod) : 'prepaid-whatsapp',
    paymentStatus: (doc.paymentStatus ?? 'pending') as PaymentStatus,
    ...(doc.razorpayOrderId ? { razorpayOrderId: String(doc.razorpayOrderId) } : {}),
    ...(doc.razorpayPaymentId ? { razorpayPaymentId: String(doc.razorpayPaymentId) } : {}),
    ...(doc.courierName ? { courierName: String(doc.courierName) } : {}),
    ...(doc.awbCode ? { awbCode: String(doc.awbCode) } : {}),
    ...(doc.trackingUrl ? { trackingUrl: String(doc.trackingUrl) } : {}),
    ...(doc.shiprocketOrderId ? { shiprocketOrderId: String(doc.shiprocketOrderId) } : {}),
    ...(doc.shiprocketShipmentId ? { shiprocketShipmentId: String(doc.shiprocketShipmentId) } : {}),
    ...(doc.trackingStatus ? { trackingStatus: String(doc.trackingStatus) } : {}),
    ...(doc.lastTrackedAt ? { lastTrackedAt: new Date(doc.lastTrackedAt).toISOString() } : {}),
    ...(doc.substitutionNote ? { substitutionNote: String(doc.substitutionNote) } : {}),
    status: (doc.status ?? 'pending') as OrderStatus,
    createdAt: (doc.createdAt ? new Date(doc.createdAt) : new Date()).toISOString(),
  }
}

export async function getCustomerProfile(uid: string): Promise<CustomerProfile> {
  if (!isDbEnabled()) return { name: '', addresses: [] }
  try {
    await connectToDatabase()
    const user = await UserModel.findOne({ uid }).select('name addresses').lean()
    const raw = (user?.addresses ?? []) as Array<{
      label?: string | null
      address?: string | null
      city?: string | null
      pincode?: string | null
    }>
    return {
      name: user?.name ? String(user.name) : '',
      addresses: raw
        .filter((a) => a.address && a.city && a.pincode)
        .map((a) => ({
          label: a.label || 'Saved Address',
          address: String(a.address),
          city: String(a.city),
          pincode: String(a.pincode),
        })),
    }
  } catch (error) {
    console.error('[orders] getCustomerProfile error:', error)
    return { name: '', addresses: [] }
  }
}

export async function getSavedAddresses(uid: string): Promise<SavedAddress[]> {
  const profile = await getCustomerProfile(uid)
  return profile.addresses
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
      address: addr.address.trim(),
      city: addr.city.trim(),
      pincode: addr.pincode.trim(),
    }
    if (!existing) {
      if (!phone) return
      await UserModel.create({
        uid,
        phone,
        name: name.trim(),
        addresses: [normalized],
      })
      return
    }

    const current = (existing.addresses ?? []) as Array<{
      label?: string
      address?: string
      city?: string
      pincode?: string
    }>
    const alreadySaved = current.some(
      (a) =>
        a.address?.toLowerCase() === normalized.address.toLowerCase() &&
        a.pincode === normalized.pincode,
    )
    if (!alreadySaved) {
      const updated = [normalized, ...current].slice(0, 3)
      existing.set('addresses', updated)
    }
    if (name.trim()) {
      existing.name = name.trim()
    }
    await existing.save()
  } catch (error) {
    console.error('[orders] upsertCustomerAddress error:', error)
  }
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
    .map((a) => ({
      label: (a.label || 'Delivery Address').trim().slice(0, 40),
      address: a.address.trim().slice(0, 400),
      city: a.city.trim().slice(0, 80),
      pincode: a.pincode.trim(),
    }))

  const existing = await UserModel.findOne({ uid })
  if (!existing) {
    if (!phone) return
    await UserModel.create({
      uid,
      phone,
      name: name.trim().slice(0, 100),
      addresses: cleanAddresses,
    })
    return
  }
  existing.name = name.trim().slice(0, 100)
  existing.set('addresses', cleanAddresses)
  await existing.save()
}

export function generateOrderNumber() {
  const rand = Math.floor(1000 + Math.random() * 9000)
  return `BB${Date.now().toString().slice(-6)}${rand}`
}

export async function createOrder(
  order: Omit<Order, 'orderNumber' | 'status' | 'createdAt'>,
) {
  if (!isDbEnabled()) {
    throw new Error('Order persistence requires MONGODB_URI to be configured.')
  }
  const orderNumber = generateOrderNumber()
  await connectToDatabase()
  const created = await OrderModel.create({
    ...order,
    orderNumber,
    status: 'pending',
  })
  return toOrder(created)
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
    const docs = await OrderModel.find().select('-__v').sort({ createdAt: -1 }).limit(200).lean()
    return docs.map(toOrder)
  } catch (error) {
    console.error('[orders] getOrders error:', error)
    return []
  }
}

export async function getOrdersByCustomer(uid: string, phone?: string | null): Promise<Order[]> {
  if (!isDbEnabled()) return []
  try {
    await connectToDatabase()
    const cleanDigits = (phone || '').replace(/\D/g, '').slice(-10)
    const phoneVariants = cleanDigits.length === 10
      ? [phone, cleanDigits, `+91${cleanDigits}`, `91${cleanDigits}`].filter(Boolean)
      : phone
        ? [phone]
        : []
    const query = phoneVariants.length
      ? { $or: [{ 'customer.uid': uid }, { 'customer.phone': { $in: phoneVariants } }] }
      : { 'customer.uid': uid }
    const docs = await OrderModel.find(query).sort({ createdAt: -1 }).lean()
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
    const doc = await OrderModel.findOne({ orderNumber }).lean()
    return doc ? toOrder(doc) : null
  } catch (error) {
    console.error('[orders] getOrderByNumber error:', error)
    return null
  }
}

export async function getCustomerOrderByNumber(
  orderNumber: string,
  uid: string,
  phone?: string | null,
): Promise<Order | null> {
  if (!isDbEnabled()) return null
  try {
    await connectToDatabase()
    const cleanDigits = (phone || '').replace(/\D/g, '').slice(-10)
    const phoneVariants =
      cleanDigits.length === 10
        ? [phone, cleanDigits, `+91${cleanDigits}`, `91${cleanDigits}`].filter(Boolean)
        : phone
          ? [phone]
          : []
    const ownerFilter = phoneVariants.length
      ? { $or: [{ 'customer.uid': uid }, { 'customer.phone': { $in: phoneVariants } }] }
      : { 'customer.uid': uid }
    const doc = await OrderModel.findOne({ orderNumber, ...ownerFilter }).lean()
    return doc ? toOrder(doc) : null
  } catch (error) {
    console.error('[orders] getCustomerOrderByNumber error:', error)
    return null
  }
}

/**
 * Removes customer saved profile/addresses and scrubs personal PII from order history
 * while preserving anonymous order totals for studio accounting.
 */
export async function deleteCustomerAccountAndData(
  uid: string,
  phone?: string | null,
): Promise<{ deletedProfile: boolean; anonymizedOrders: number }> {
  if (!isDbEnabled()) {
    throw new Error('Database not configured.')
  }
  await connectToDatabase()
  const userDel = await UserModel.deleteOne({ uid })

  const cleanDigits = (phone || '').replace(/\D/g, '').slice(-10)
  const phoneVariants = cleanDigits.length === 10
    ? [phone, cleanDigits, `+91${cleanDigits}`, `91${cleanDigits}`].filter(Boolean)
    : phone
      ? [phone]
      : []
  const orderFilter = phoneVariants.length
    ? { $or: [{ 'customer.uid': uid }, { 'customer.phone': { $in: phoneVariants } }] }
    : { 'customer.uid': uid }

  const orderUpdate = await OrderModel.updateMany(orderFilter, {
    $set: {
      'customer.uid': null,
      'customer.name': 'Deleted Customer',
      'customer.phone': 'deleted',
      'customer.address': 'Removed by user request',
      'customer.notes': '',
    },
  })

  return {
    deletedProfile: userDel.deletedCount > 0,
    anonymizedOrders: orderUpdate.modifiedCount ?? 0,
  }
}
