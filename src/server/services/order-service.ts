import 'server-only'
import { connectToDatabase } from '@/server/database/mongodb'
import { OrderModel } from '@/server/database/models'
import { isDbEnabled } from '@/config/env'
import { type Order, type OrderItem, type OrderStatus, ORDER_STATUSES } from '@/types/order'

export type { Order, OrderItem, OrderStatus }
export { ORDER_STATUSES }

function toOrder(doc: any): Order {
  return {
    orderNumber: doc.orderNumber,
    items: doc.items ?? [],
    subtotal: doc.subtotal,
    customer: doc.customer ?? {},
    paymentMethod: doc.paymentMethod ?? 'cod',
    status: doc.status ?? 'pending',
    createdAt: (doc.createdAt ? new Date(doc.createdAt) : new Date()).toISOString(),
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
