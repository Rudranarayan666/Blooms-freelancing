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

function toOrder(doc: any): Order {
  const subtotal = Number(doc.subtotal ?? 0)
  const shippingFee = Number(doc.shippingFee ?? 0)
  return {
    orderNumber: doc.orderNumber,
    items: doc.items ?? [],
    subtotal,
    shippingFee,
    totalAmount: Number(doc.totalAmount ?? subtotal + shippingFee),
    customer: doc.customer ?? {},
    paymentMethod: doc.paymentMethod ?? 'prepaid-whatsapp',
    paymentStatus: (doc.paymentStatus ?? 'pending') as PaymentStatus,
    ...(doc.razorpayOrderId ? { razorpayOrderId: doc.razorpayOrderId } : {}),
    ...(doc.razorpayPaymentId ? { razorpayPaymentId: doc.razorpayPaymentId } : {}),
    ...(doc.courierName ? { courierName: doc.courierName } : {}),
    ...(doc.awbCode ? { awbCode: doc.awbCode } : {}),
    ...(doc.trackingUrl ? { trackingUrl: doc.trackingUrl } : {}),
    ...(doc.substitutionNote ? { substitutionNote: doc.substitutionNote } : {}),
    status: doc.status ?? 'pending',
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
  const orderNumber = generateOrderNumber()
  if (!isDbEnabled()) {
    return {
      ...order,
      orderNumber,
      status: 'pending' as OrderStatus,
      createdAt: new Date().toISOString(),
    }
  }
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
    const query = phone
      ? { $or: [{ 'customer.uid': uid }, { 'customer.phone': phone }] }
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
