export type OrderItem = {
  slug: string
  name: string
  price: number
  quantity: number
  image?: string
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'out-for-delivery'
  | 'delivered'
  | 'cancelled'
  | 'sent-via-whatsapp'

export type Order = {
  orderNumber: string
  items: OrderItem[]
  subtotal: number
  customer: {
    name?: string
    phone?: string
    uid?: string
    address?: string
    city?: string
    pincode?: string
    notes?: string
  }
  paymentMethod: string
  status: OrderStatus
  createdAt: string
}

export const ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
  'out-for-delivery',
  'delivered',
  'cancelled',
  'sent-via-whatsapp',
]
