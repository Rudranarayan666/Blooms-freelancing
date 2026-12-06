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

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded'

export type Order = {
  orderNumber: string
  items: OrderItem[]
  subtotal: number
  shippingFee?: number
  totalAmount?: number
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
  paymentStatus?: PaymentStatus
  razorpayOrderId?: string
  razorpayPaymentId?: string
  courierName?: string
  awbCode?: string
  trackingUrl?: string
  shiprocketOrderId?: string
  shiprocketShipmentId?: string
  trackingStatus?: string
  lastTrackedAt?: string
  substitutionNote?: string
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

export const PAYMENT_STATUSES: PaymentStatus[] = ['pending', 'paid', 'failed', 'refunded']
