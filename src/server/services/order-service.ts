import 'server-only'
import { connectToDatabase } from '@/server/database/mongodb'
import { OrderModel, UserModel } from '@/server/database/models'
import { isDbEnabled } from '@/config/env'
import { type Order, type OrderItem, type OrderStatus, ORDER_STATUSES } from '@/types/order'

export type { Order, OrderItem, OrderStatus }
export { ORDER_STATUSES }

export type SavedAddress = {
  label?: string
  address: string
  city: string
  pincode: string
}

function toOrder(doc: any): Order {
  return {
    orderNumber: doc.orderNumber,
    items: doc.items ?? [],
    subtotal: doc.subtotal,
    customer: doc.customer ?? {},
    paymentMethod: doc.paymentMethod ?? 'prepaid-whatsapp',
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
      label?: string | null
      address?: string | null
      city?: string | null
      pincode?: string | null
    }>
    return raw
      .filter((a) => a.address && a.city && a.pincode)
      .map((a) => ({
        label: a.label || 'Saved Address',
        address: String(a.address),
        city: String(a.city),
        pincode: String(a.pincode),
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

export async function createOrder(order: Omit<Order, 'orderNumber' | 'status' | 'createdAt'>) {
  const orderNumber = generateOrderNumber()
  if (!isDbEnabled()) {
    // Preview mode: return a simulated confirmed order without persisting.
    return { ...order, orderNumber, status: 'pending' as OrderStatus, createdAt: new Date().toISOString() }
  }
  await connectToDatabase()
  const created = await OrderModel.create({ ...order, orderNumber, status: 'pending' })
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
    console.error('[v0] getOrdersByCustomer error:', error)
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
    console.error('[v0] getOrderByNumber error:', error)
    return null
  }
}
