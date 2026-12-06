import 'server-only'
import mongoose, { Schema, type InferSchemaType, type Model } from 'mongoose'

/* ----------------------------- Category ----------------------------- */

const CategorySchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    label: { type: String, required: true },
    name: { type: String, required: true },
    icon: { type: String, default: '' },
    blurb: { type: String, default: '' },
    order: { type: Number, default: 0 },
    seoTitle: { type: String, default: '' },
    seoDescription: { type: String, default: '' },
  },
  { timestamps: true },
)
CategorySchema.index({ order: 1, createdAt: 1 })

/* ----------------------------- Product ------------------------------ */

const ProductSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    originalPrice: { type: Number },
    images: { type: [String], default: [] },
    categories: { type: [String], default: [], index: true },
    description: { type: String, default: '' },
    productDetails: { type: [String], default: [] },
    pleaseNote: { type: String, default: '' },
    inStock: { type: Boolean, default: true },
    stockQuantity: { type: Number, default: 0 },
    availability: {
      type: String,
      enum: ['in-stock', 'made-to-order'],
      default: 'in-stock',
    },
    bestSeller: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    seoTitle: { type: String, default: '' },
    seoDescription: { type: String, default: '' },
  },
  { timestamps: true },
)
ProductSchema.index({ active: 1, createdAt: -1 })

/* ----------------------------- User --------------------------------- */

const UserSchema = new Schema(
  {
    uid: { type: String, required: true, unique: true, index: true },
    phone: { type: String, required: true, unique: true },
    name: { type: String, default: '' },
    addresses: {
      type: [
        {
          label: String,
          address: String,
          city: String,
          pincode: String,
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
)

/* --------------------------- Site content --------------------------- */

const SiteContentSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    value: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
)

/* ------------------------------ Order ------------------------------- */

const OrderItemSchema = new Schema(
  {
    slug: String,
    name: String,
    price: Number,
    quantity: Number,
    image: String,
  },
  { _id: false },
)

const OrderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    items: { type: [OrderItemSchema], default: [] },
    subtotal: { type: Number, required: true },
    shippingFee: { type: Number, default: 0 },
    totalAmount: { type: Number },
    customer: {
      name: String,
      phone: { type: String, index: true },
      uid: { type: String, index: true },
      address: String,
      city: String,
      pincode: String,
      notes: String,
    },
    paymentMethod: { type: String, default: 'prepaid-whatsapp' },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'refunded'],
      default: 'pending',
    },
    razorpayOrderId: { type: String, index: true },
    razorpayPaymentId: String,
    courierName: String,
    awbCode: String,
    trackingUrl: String,
    substitutionNote: String,
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'preparing', 'out-for-delivery', 'delivered', 'cancelled', 'sent-via-whatsapp'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: true },
)
OrderSchema.index({ createdAt: -1 })
OrderSchema.index({ 'customer.uid': 1, createdAt: -1 })
OrderSchema.index({ 'customer.phone': 1, createdAt: -1 })

export type CategoryDoc = InferSchemaType<typeof CategorySchema>
export type ProductDoc = InferSchemaType<typeof ProductSchema>
export type OrderDoc = InferSchemaType<typeof OrderSchema>
export type SiteContentDoc = InferSchemaType<typeof SiteContentSchema>
export type UserDoc = InferSchemaType<typeof UserSchema>

export const CategoryModel: Model<CategoryDoc> =
  mongoose.models.Category || mongoose.model('Category', CategorySchema)

export const ProductModel: Model<ProductDoc> =
  mongoose.models.Product || mongoose.model('Product', ProductSchema)

export const SiteContentModel: Model<SiteContentDoc> =
  mongoose.models.SiteContent || mongoose.model('SiteContent', SiteContentSchema)

export const OrderModel: Model<OrderDoc> =
  mongoose.models.Order || mongoose.model('Order', OrderSchema)

export const UserModel: Model<UserDoc> =
  mongoose.models.User || mongoose.model('User', UserSchema)
