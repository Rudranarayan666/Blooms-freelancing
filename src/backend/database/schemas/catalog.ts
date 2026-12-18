import { Schema } from 'mongoose'

/* ----------------------------- Category ----------------------------- */

export const CategorySchema = new Schema(
  {
    slug: { type: String, required: true, unique: true },
    label: { type: String, required: true },
    name: { type: String, required: true },
    icon: { type: String, default: '' },
    imagePublicId: { type: String, default: '' },
    blurb: { type: String, default: '' },
    parentSlug: { type: String, default: '', trim: true },
    featured: { type: Boolean, default: false },
    showOnHomepage: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    seoTitle: { type: String, default: '' },
    seoDescription: { type: String, default: '' },
  },
  { timestamps: true },
)
CategorySchema.index({ active: 1, order: 1, createdAt: 1 })
CategorySchema.index({ parentSlug: 1, featured: -1 })

/* ----------------------------- Product ------------------------------ */

const ProductVariantSchema = new Schema(
  {
    id: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    sku: { type: String, default: '', trim: true },
    colour: { type: String, default: '', trim: true },
    price: { type: Number, min: 0 },
    originalPrice: { type: Number, min: 0 },
    inStock: { type: Boolean, default: true },
    stockQuantity: { type: Number, min: 0 },
  },
  { _id: false },
)

export const ProductSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true },
    sku: { type: String, sparse: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    /** Internal wholesale/purchase cost — strictly restricted to admin/owner roles. */
    costPrice: { type: Number, min: 0 },
    price: { type: Number, required: true, min: 0 },
    originalPrice: { type: Number, min: 0 },
    discountAmount: { type: Number, min: 0 },
    discountPercent: { type: Number, min: 0, max: 95 },
    images: { type: [String], default: [] },
    imagePublicIds: { type: [String], default: [] },
    categories: { type: [String], default: [], index: true },
    subcategories: { type: [String], default: [] },
    tags: { type: [String], default: [] },
    variants: { type: [ProductVariantSchema], default: [] },
    displayOrder: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['published', 'draft', 'archived'],
      default: 'published',
      index: true,
    },
    partialPaymentEnabled: { type: Boolean, default: false },
    minAdvancePercent: { type: Number, min: 10, max: 100, default: 50 },
    description: { type: String, default: '' },
    productDetails: { type: [String], default: [] },
    pleaseNote: { type: String, default: '' },
    inStock: { type: Boolean, default: true },
    stockQuantity: { type: Number, default: 0, min: 0 },
    trackInventory: { type: Boolean, default: false },
    lowStockThreshold: { type: Number, default: 3, min: 0 },
    availability: {
      type: String,
      enum: ['in-stock', 'made-to-order'],
      default: 'in-stock',
    },
    shippingType: {
      type: String,
      enum: ['local-fresh', 'pan-india'],
      default: 'pan-india',
    },
    isHamperBase: { type: Boolean, default: false },
    isHamperAddon: { type: Boolean, default: true },
    weightGrams: { type: Number, default: 500, min: 1 },
    dimensionsCm: {
      length: { type: Number, default: 20, min: 1 },
      breadth: { type: Number, default: 20, min: 1 },
      height: { type: Number, default: 15, min: 1 },
    },
    ratingAvg: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    bestSeller: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    seoTitle: { type: String, default: '' },
    seoDescription: { type: String, default: '' },
  },
  { timestamps: true },
)
ProductSchema.index({ active: 1, createdAt: -1 })
ProductSchema.index({ active: 1, inStock: 1, price: 1 })
ProductSchema.index({ active: 1, bestSeller: 1 })
ProductSchema.index({ status: 1, active: 1, displayOrder: 1 })
ProductSchema.index({ tags: 1 })
ProductSchema.index({ name: 'text', description: 'text', categories: 'text', tags: 'text' })

/* -------------------------- Hamper Config --------------------------- */

export const HamperConfigSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    baseProductSlugs: { type: [String], default: [] },
    allowedAddonSlugs: { type: [String], default: [] },
    basePackagingFee: { type: Number, default: 0, min: 0 },
    discountPercent: { type: Number, default: 0, min: 0, max: 50 },
    maxAddons: { type: Number, default: 5, min: 1, max: 15 },
    allowPersonalisation: { type: Boolean, default: true },
    active: { type: Boolean, default: true },
    featured: { type: Boolean, default: false },
  },
  { timestamps: true },
)
HamperConfigSchema.index({ active: 1, featured: -1 })

/* ----------------------------- Coupon ------------------------------- */

export const CouponSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: '' },
    discountType: { type: String, enum: ['percent', 'flat'], required: true },
    discountValue: { type: Number, required: true, min: 0 },
    minOrderAmount: { type: Number, default: 0, min: 0 },
    maxDiscountAmount: { type: Number, min: 0 },
    usageLimit: { type: Number, min: 1 },
    usedCount: { type: Number, default: 0, min: 0 },
    perCustomerLimit: { type: Number, default: 1, min: 1 },
    startsAt: { type: Date },
    expiresAt: { type: Date },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
)
CouponSchema.index({ active: 1, expiresAt: 1 })
CouponSchema.index({ createdAt: -1 })

/* ----------------------------- Review ------------------------------- */

export const ReviewSchema = new Schema(
  {
    productSlug: { type: String, required: true, index: true },
    uid: { type: String, required: true, index: true },
    customerName: { type: String, required: true, trim: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, default: '', trim: true },
    comment: { type: String, required: true, trim: true },
    images: { type: [String], default: [] },
    imagePublicIds: { type: [String], default: [] },
    verifiedPurchase: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    adminNote: { type: String, default: '' },
  },
  { timestamps: true },
)
ReviewSchema.index({ productSlug: 1, status: 1, createdAt: -1 })
ReviewSchema.index({ status: 1, createdAt: -1 })
ReviewSchema.index({ createdAt: -1 })
ReviewSchema.index({ uid: 1, productSlug: 1 }, { unique: true })
