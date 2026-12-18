import { Schema } from 'mongoose'
import {
  ORDER_STATUSES,
  PAYMENT_LEDGER_STATUSES,
  PAYMENT_STATUSES,
  SHIPMENT_STATUSES,
} from '@/shared/types/order'

/* ------------------------------ Order ------------------------------- */

const OrderItemSchema = new Schema(
  {
    slug: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    originalPrice: { type: Number, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    image: { type: String, default: '' },
    itemType: {
      type: String,
      enum: ['standard', 'custom-hamper'],
      default: 'standard',
    },
    hamperDetails: {
      configSlug: String,
      baseSlug: String,
      baseName: String,
      addons: [
        {
          slug: String,
          name: String,
          quantity: Number,
          unitPrice: Number,
        },
      ],
      packagingFee: Number,
      bundleDiscount: Number,
    },
    personalisation: {
      giftNote: String,
      recipientName: String,
      senderName: String,
    },
    substitutionPreference: {
      type: String,
      enum: ['confirm-whatsapp', 'artist-choice'],
    },
    partialPaymentAllowed: { type: Boolean, default: false },
    minAdvancePercent: { type: Number, min: 10, max: 100 },
  },
  { _id: false },
)

const CollectionEntrySchema = new Schema(
  {
    id: { type: String, required: true },
    source: { type: String, enum: ['razorpay', 'manual-offline'], required: true },
    method: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    referenceNumber: { type: String, default: '' },
    note: { type: String, default: '' },
    collectedBy: { type: String, required: true },
    collectedAt: { type: Date, default: Date.now },
  },
  { _id: false },
)

const StatusHistorySchema = new Schema(
  {
    status: { type: String, enum: ORDER_STATUSES, required: true },
    note: { type: String, default: '' },
    updatedBy: { type: String, required: true },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false },
)

export const OrderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    items: { type: [OrderItemSchema], default: [] },
    subtotal: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    shippingFee: { type: Number, default: 0, min: 0 },
    partialPaymentFee: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    couponCode: { type: String, default: '', uppercase: true },
    currency: { type: String, default: 'INR' },
    customer: {
      name: String,
      phone: { type: String, index: true },
      uid: { type: String, index: true },
      address: String,
      addressLine2: String,
      landmark: String,
      city: String,
      state: String,
      pincode: String,
      deliveryInstructions: String,
      notes: String,
    },
    paymentMethod: {
      type: String,
      enum: ['razorpay', 'prepaid-whatsapp'],
      default: 'razorpay',
    },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: 'pending',
      index: true,
    },
    paymentLedgerStatus: {
      type: String,
      enum: PAYMENT_LEDGER_STATUSES,
      default: 'UNPAID',
      index: true,
    },
    isPartialPaymentOrder: { type: Boolean, default: false },
    onlineAdvanceExpected: { type: Number, min: 0 },
    onlinePaidAmount: { type: Number, default: 0, min: 0 },
    offlineCollectedAmount: { type: Number, default: 0, min: 0 },
    outstandingBalance: { type: Number, default: 0, min: 0 },
    collectionEntries: { type: [CollectionEntrySchema], default: [] },
    razorpayOrderId: { type: String, sparse: true, index: true },
    razorpayPaymentId: { type: String, sparse: true, index: true },
    paidAt: { type: Date },
    idempotencyKey: { type: String },
    inventoryReserved: { type: Boolean, default: false },
    couponReserved: { type: Boolean, default: false },
    reconcileLockAt: { type: Date },
    reservedItems: {
      type: [
        {
          slug: { type: String, required: true },
          quantity: { type: Number, required: true, min: 1 },
        },
      ],
      default: [],
      _id: false,
    },
    shippingZone: {
      type: String,
      enum: ['local-mumbai-thane', 'pan-india'],
      default: 'pan-india',
    },
    personalisation: {
      giftNote: { type: String, default: '' },
      recipientName: { type: String, default: '' },
      senderName: { type: String, default: '' },
    },
    substitutionPreference: {
      type: String,
      enum: ['confirm-whatsapp', 'artist-choice'],
      default: 'confirm-whatsapp',
    },
    substitutionRecord: {
      requested: { type: Boolean, default: false },
      note: { type: String, default: '' },
    customerNote: { type: String, default: '' },
      customerApproved: { type: Boolean },
      updatedAt: { type: Date },
    },
    dispatchApproved: { type: Boolean, default: false },
    dispatchApprovedAt: { type: Date },
    refundRequired: { type: Boolean, default: false },
    shipmentStatus: {
      type: String,
      enum: SHIPMENT_STATUSES,
      default: 'not-created',
    },
    awbCode: { type: String, default: '', index: true },
    courierName: { type: String, default: '' },
    trackingUrl: { type: String, default: '' },
    statusHistory: { type: [StatusHistorySchema], default: [] },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'pending',
      index: true,
    },
    expiresAt: { type: Date },
  },
  { timestamps: true },
)
OrderSchema.index({ createdAt: -1 })
OrderSchema.index({ 'customer.uid': 1, createdAt: -1 })
OrderSchema.index({ 'customer.phone': 1, createdAt: -1 })
OrderSchema.index(
  { 'customer.uid': 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      'customer.uid': { $type: 'string' },
      idempotencyKey: { $type: 'string' },
    },
  },
)
OrderSchema.index({ couponCode: 1, 'customer.uid': 1 })
// Reconciliation scans unpaid orders whose reservation window has ended.
OrderSchema.index({ status: 1, paymentStatus: 1, expiresAt: 1 })

/* ----------------------------- Payment ------------------------------ */

export const PaymentSchema = new Schema(
  {
    orderNumber: { type: String, required: true, index: true },
    uid: { type: String, default: null, index: true },
    provider: { type: String, enum: ['razorpay'], default: 'razorpay' },
    razorpayOrderId: { type: String, required: true, unique: true },
    razorpayPaymentId: { type: String, sparse: true, unique: true },
    amount: { type: Number, required: true, min: 0 },
    amountPaise: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    method: { type: String, default: '' },
    status: {
      type: String,
      enum: ['created', 'authorized', 'captured', 'failed', 'refunded', 'partially-refunded'],
      default: 'created',
      index: true,
    },
    refundedAmount: { type: Number, default: 0, min: 0 },
    refundIds: { type: [String], default: [] },
    refundInProgress: { type: Boolean, default: false },
    refundLockAt: { type: Date },
    refundAttempt: {
      id: String,
      amountInr: Number,
      createdAt: Date,
    },
    failureCode: { type: String, default: '' },
    failureReason: { type: String, default: '' },
    rawPayload: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
)
PaymentSchema.index({ createdAt: -1 })

/* -------------------------- Webhook Event --------------------------- */

export const WebhookEventSchema = new Schema(
  {
    provider: { type: String, enum: ['razorpay', 'shiprocket'], required: true },
    eventId: { type: String, required: true },
    eventType: { type: String, required: true },
    signatureValid: { type: Boolean, required: true },
    status: {
      type: String,
      enum: ['processing', 'processed', 'ignored', 'failed'],
      default: 'processed',
    },
    error: { type: String, default: '' },
    processedAt: { type: Date, default: Date.now },
    payload: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
)
WebhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true })
WebhookEventSchema.index({ createdAt: -1 })
WebhookEventSchema.index({ processedAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 })

/* ---------------------------- Shipment ------------------------------ */

const TrackingEventSchema = new Schema(
  {
    date: String,
    activity: String,
    location: String,
    status: String,
  },
  { _id: false },
)

export const ShipmentSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    provider: { type: String, enum: ['shiprocket'], default: 'shiprocket' },
    shiprocketOrderId: { type: Number },
    shipmentId: { type: Number, index: true },
    awbCode: { type: String, sparse: true, index: true },
    courierCompanyId: { type: Number },
    courierName: { type: String, default: '' },
    etd: { type: String, default: '' },
    labelUrl: { type: String, default: '' },
    manifestUrl: { type: String, default: '' },
    trackingUrl: { type: String, default: '' },
    status: { type: String, default: 'pending-approval', index: true },
    pickupLocation: { type: String, default: 'Primary' },
    weightGrams: { type: Number, default: 500, min: 1 },
    dimensionsCm: {
      length: { type: Number, default: 20 },
      breadth: { type: Number, default: 20 },
      height: { type: Number, default: 15 },
    },
    approvedByAdminAt: { type: Date },
    dispatchInProgress: { type: Boolean, default: false },
    dispatchLockAt: { type: Date },
    lastSyncedAt: { type: Date },
    lastError: { type: String, default: '' },
    trackingEvents: { type: [TrackingEventSchema], default: [] },
  },
  { timestamps: true },
)
ShipmentSchema.index({ createdAt: -1 })
