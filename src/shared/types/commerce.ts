import type { SubstitutionPreference } from './order'

export type SavedAddress = {
  id?: string
  label?: string
  recipientName?: string
  recipientPhone?: string
  address: string
  addressLine2?: string
  landmark?: string
  city: string
  state?: string
  pincode: string
  deliveryInstructions?: string
  isDefault?: boolean
}

export type BrowsingHistoryEntry = {
  slug: string
  category?: string
  viewedAt: string
}

export type CustomerProfile = {
  uid: string
  phone: string | null
  name: string
  firstName?: string
  lastName?: string
  email?: string
  addresses: SavedAddress[]
  browsingHistory?: BrowsingHistoryEntry[]
  isProfileComplete?: boolean
  status?: 'active' | 'blocked' | 'deleted'
  isBlocked?: boolean
  lastLoginAt?: string
  createdAt?: string
}

export type CartSyncItem = {
  slug: string
  qty: number
  itemType?: 'standard' | 'custom-hamper'
  hamperConfigSlug?: string
  addonSlugs?: Array<{ slug: string; qty: number }>
  personalisation?: {
    giftNote?: string
    recipientName?: string
    senderName?: string
  }
  substitutionPreference?: SubstitutionPreference
}

export type HamperConfig = {
  slug: string
  title: string
  description: string
  baseProductSlugs: string[]
  allowedAddonSlugs: string[]
  basePackagingFee: number
  discountPercent: number
  maxAddons: number
  allowPersonalisation: boolean
  active: boolean
  featured: boolean
}

export type CouponDiscountType = 'percent' | 'flat'

export type CouponRecord = {
  code: string
  description: string
  discountType: CouponDiscountType
  discountValue: number
  minOrderAmount: number
  maxDiscountAmount?: number
  usageLimit?: number
  usedCount: number
  perCustomerLimit: number
  startsAt?: string
  expiresAt?: string
  active: boolean
}

export type PaymentStatusRecord =
  | 'created'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'refunded'
  | 'partially-refunded'

export type PaymentRecord = {
  orderNumber: string
  uid?: string | null
  provider: 'razorpay'
  razorpayOrderId: string
  razorpayPaymentId?: string
  amount: number
  amountPaise: number
  currency: string
  method?: string
  status: PaymentStatusRecord
  refundedAmount: number
  refundIds: string[]
  failureCode?: string
  failureReason?: string
  createdAt: string
  updatedAt: string
}

export type ShipmentTrackingEvent = {
  date: string
  activity: string
  location: string
  status: string
}

export type ShipmentRecord = {
  orderNumber: string
  provider: 'shiprocket'
  shiprocketOrderId?: number
  shipmentId?: number
  awbCode?: string
  courierCompanyId?: number
  courierName?: string
  etd?: string
  labelUrl?: string
  manifestUrl?: string
  trackingUrl?: string
  status: string
  pickupLocation: string
  weightGrams: number
  approvedByAdminAt?: string
  lastSyncedAt?: string
  lastError?: string
  trackingEvents: ShipmentTrackingEvent[]
  createdAt: string
  updatedAt: string
}

export type ReviewStatus = 'pending' | 'approved' | 'rejected'

export type ReviewRecord = {
  id: string
  productSlug: string
  uid?: string
  customerName: string
  rating: number
  title: string
  comment: string
  images: string[]
  verifiedPurchase: boolean
  status: ReviewStatus
  adminNote?: string
  createdAt: string
}

export type StoreMode = 'NORMAL' | 'PAUSE_NEW_ORDERS' | 'MAINTENANCE_MODE'

export type AdminRole = 'owner' | 'admin' | 'staff'

export type AdminUserRecord = {
  id: string
  username: string
  displayName: string
  role: AdminRole
  active: boolean
  lastLoginAt?: string
  createdAt: string
}

export type SiteSettings = {
  contactPhone: string
  contactEmail: string
  contactAddress: string
  showFloatingWhatsApp: boolean
  showBestSellers: boolean
  showTestimonials: boolean
  freeShippingThresholdLocal: number
  freeShippingThresholdPanIndia: number
  localShippingFee: number
  panIndiaShippingFee: number
  localPincodePrefixes: string[]
  customHamperEnabled: boolean
  couponsEnabled: boolean
  reviewsRequireApproval: boolean
  storeMode: StoreMode
  maintenanceMessage: string
  storeModeReason: string
  storeModeUpdatedBy?: string
  storeModeUpdatedAt?: string
  /** Allows approved products to take part online and the rest at delivery. */
  partialPaymentEnabled: boolean
  /** Fixed minimum amount (₹) the customer must pay online for a partial-payment order. */
  partialPaymentMinAdvance: number
  /** Extra fee (₹) added only when the customer pays part now and the rest at delivery. */
  partialPaymentFee: number
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  contactPhone: '7208912982',
  contactEmail: 'bloomblossom.customercare@gmail.com',
  contactAddress:
    'Halima Apt, 104, Near Gazi Tower, Kismat Colony, Mumbra Kausa, Thane – 400612',
  showFloatingWhatsApp: true,
  showBestSellers: true,
  showTestimonials: true,
  freeShippingThresholdLocal: 999,
  freeShippingThresholdPanIndia: 1499,
  localShippingFee: 79,
  panIndiaShippingFee: 149,
  localPincodePrefixes: ['400', '401', '421'],
  customHamperEnabled: true,
  couponsEnabled: true,
  reviewsRequireApproval: true,
  storeMode: 'NORMAL',
  maintenanceMessage:
    "We're preparing fresh studio updates. Existing orders and scheduled deliveries continue as normal.",
  storeModeReason: '',
  partialPaymentEnabled: false,
  partialPaymentMinAdvance: 1500,
  partialPaymentFee: 0,
}

export type NewsletterSubscriberRecord = {
  id: string
  contact: string
  channel: 'email' | 'whatsapp'
  name?: string
  status: 'subscribed' | 'unsubscribed'
  source?: string
  createdAt: string
}

export type ContactInquiryRecord = {
  id: string
  name: string
  phone: string
  email?: string
  message: string
  channel: 'web' | 'whatsapp'
  status: 'new' | 'responded' | 'closed'
  createdAt: string
}

export type AdminAuditLogRecord = {
  id: string
  action: string
  entityType: string
  entityId: string
  summary: string
  ip?: string
  createdAt: string
}

export type DailyRevenuePoint = {
  date: string
  label: string
  revenue: number
  orders: number
}

export type TopProductStat = {
  slug: string
  name: string
  unitsSold: number
  revenue: number
  isFastSelling: boolean
}

export type CategoryAnalyticsStat = {
  slug: string
  name: string
  productCount: number
  inStockCount: number
  unitsSold: number
  revenue: number
}

export type AdminDashboardAnalytics = {
  totalProducts: number
  totalCategories: number
  bestSellerCount: number
  trendingCount: number
  totalOrders: number
  paidOrdersCount: number
  pendingOrdersCount: number
  cancelledOrdersCount: number
  refundedOrdersCount: number
  cancellationRatePercent: number
  paidRevenue: number
  last7DaysRevenue: number
  last7DaysOrders: number
  last30DaysRevenue: number
  averageOrderValue: number
  pendingDispatchCount: number
  pendingReviewsCount: number
  totalCustomers: number
  newsletterCount: number
  dailyRevenueTrend: DailyRevenuePoint[]
  topProducts: TopProductStat[]
  categoryBreakdown: CategoryAnalyticsStat[]
  paymentBreakdown: {
    razorpayOrders: number
    whatsappOrders: number
    paidRevenue: number
    pendingRevenue: number
  }
  zoneBreakdown: {
    localOrders: number
    panIndiaOrders: number
  }
  couponStats: {
    activeCount: number
    totalRedemptions: number
  }
  costMarginSummary?: {
    productsWithCost: number
    avgMarginPercent: number
  }
  lowStockProducts: Array<{ slug: string; name: string; inStock?: boolean; stockQuantity?: number }>
  recentOrders: Array<{
    orderNumber: string
    status: string
    paymentStatus?: string
    subtotal: number
    totalAmount?: number
    customer: { name?: string }
  }>
  recentAuditLogs: AdminAuditLogRecord[]
  statusBreakdown: Record<string, number>
}
