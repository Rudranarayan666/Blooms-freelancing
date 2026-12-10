export type SubstitutionPreference = 'confirm-whatsapp' | 'artist-choice'
export type PaymentMethod = 'razorpay' | 'prepaid-whatsapp'
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded' | 'partially-refunded'
export type ShipmentStatus =
  | 'not-created'
  | 'pending-approval'
  | 'created'
  | 'awb-assigned'
  | 'picked-up'
  | 'in-transit'
  | 'out-for-delivery'
  | 'delivered'
  | 'cancelled'
  | 'rto'
  | 'failed'

export type OrderItemType = 'standard' | 'custom-hamper'

export type OrderPersonalisation = {
  giftNote?: string
  recipientName?: string
  senderName?: string
}

export type HamperOrderDetails = {
  configSlug?: string
  baseSlug: string
  baseName: string
  addons: Array<{ slug: string; name: string; quantity: number; unitPrice: number }>
  packagingFee: number
  bundleDiscount: number
}

export type OrderItem = {
  slug: string
  name: string
  price: number
  originalPrice?: number
  quantity: number
  image?: string
  itemType?: OrderItemType
  hamperDetails?: HamperOrderDetails
  personalisation?: OrderPersonalisation
  substitutionPreference?: SubstitutionPreference
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready-for-dispatch'
  | 'out-for-delivery'
  | 'delivered'
  | 'cancelled'
  | 'refunded'
  | 'sent-via-whatsapp'

export type OrderStatusHistoryEntry = {
  status: OrderStatus
  note?: string
  updatedBy: string
  updatedAt: string
}

export type Order = {
  orderNumber: string
  items: OrderItem[]
  subtotal: number
  discountAmount?: number
  shippingFee?: number
  totalAmount?: number
  couponCode?: string
  currency?: string
  customer: {
    name?: string
    phone?: string
    uid?: string
    address?: string
    landmark?: string
    city?: string
    state?: string
    pincode?: string
    notes?: string
  }
  paymentMethod: PaymentMethod
  paymentStatus?: PaymentStatus
  razorpayOrderId?: string
  razorpayPaymentId?: string
  paidAt?: string
  inventoryReserved?: boolean
  refundRequired?: boolean
  shippingZone?: 'local-mumbai-thane' | 'pan-india'
  personalisation?: OrderPersonalisation
  substitutionPreference?: SubstitutionPreference
  substitutionRecord?: {
    requested: boolean
    note?: string
    customerApproved?: boolean
    updatedAt?: string
  }
  dispatchApproved?: boolean
  dispatchApprovedAt?: string
  shipmentStatus?: ShipmentStatus
  awbCode?: string
  courierName?: string
  trackingUrl?: string
  statusHistory?: OrderStatusHistoryEntry[]
  status: OrderStatus
  createdAt: string
}

export const ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
  'ready-for-dispatch',
  'out-for-delivery',
  'delivered',
  'cancelled',
  'refunded',
  'sent-via-whatsapp',
]

export const PAYMENT_STATUSES: PaymentStatus[] = [
  'pending',
  'paid',
  'failed',
  'refunded',
  'partially-refunded',
]

export const SHIPMENT_STATUSES: ShipmentStatus[] = [
  'not-created',
  'pending-approval',
  'created',
  'awb-assigned',
  'picked-up',
  'in-transit',
  'out-for-delivery',
  'delivered',
  'cancelled',
  'rto',
  'failed',
]

export const ALLOWED_ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['confirmed', 'preparing', 'cancelled', 'sent-via-whatsapp'],
  'sent-via-whatsapp': ['confirmed', 'preparing', 'cancelled'],
  confirmed: ['preparing', 'ready-for-dispatch', 'cancelled', 'refunded'],
  preparing: ['ready-for-dispatch', 'out-for-delivery', 'cancelled', 'refunded'],
  'ready-for-dispatch': ['out-for-delivery', 'cancelled', 'refunded'],
  'out-for-delivery': ['delivered', 'cancelled', 'refunded'],
  delivered: ['refunded'],
  cancelled: ['refunded'],
  refunded: [],
}

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true
  return ALLOWED_ORDER_STATUS_TRANSITIONS[from]?.includes(to) ?? false
}
