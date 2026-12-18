import { Schema } from 'mongoose'

/* ------------------------------ User -------------------------------- */

const AddressSchema = new Schema(
  {
    label: { type: String, default: 'Delivery Address', trim: true },
    recipientName: { type: String, default: '', trim: true },
    recipientPhone: { type: String, default: '', trim: true },
    address: { type: String, required: true, trim: true },
    addressLine2: { type: String, default: '', trim: true },
    landmark: { type: String, default: '', trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, default: '', trim: true },
    pincode: { type: String, required: true, trim: true },
    deliveryInstructions: { type: String, default: '', trim: true },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true },
)

const BrowsingHistoryItemSchema = new Schema(
  {
    slug: { type: String, required: true, trim: true },
    category: { type: String, default: '', trim: true },
    viewedAt: { type: Date, default: Date.now },
  },
  { _id: false },
)

export const UserSchema = new Schema(
  {
    uid: { type: String, required: true, unique: true },
    phone: { type: String, sparse: true, unique: true, trim: true },
    phoneKey: { type: String, sparse: true, unique: true },
    phoneKeyVersion: { type: Number, default: 1, min: 1 },
    phoneVerified: { type: Boolean, default: false },
    googleSub: { type: String, trim: true },
    googleEmail: { type: String, default: '', trim: true },
    authEmail: { type: String, trim: true, lowercase: true },
    emailVerified: { type: Boolean, default: false },
    passwordHash: { type: String, select: false },
    passwordUpdatedAt: { type: Date },
    name: { type: String, default: '', trim: true },
    firstName: { type: String, default: '', trim: true },
    lastName: { type: String, default: '', trim: true },
    email: { type: String, default: '', trim: true },
    addresses: { type: [AddressSchema], default: [] },
    browsingHistory: { type: [BrowsingHistoryItemSchema], default: [] },
    isProfileComplete: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['active', 'blocked', 'deleted'],
      default: 'active',
      index: true,
    },
    isBlocked: { type: Boolean, default: false },
    sessionVersion: { type: Number, default: 1, min: 1 },
    tokenVersion: { type: Number, default: 1, min: 1 },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
)
UserSchema.index({ createdAt: -1 })
UserSchema.index(
  { googleSub: 1 },
  {
    unique: true,
    partialFilterExpression: { googleSub: { $type: 'string' } },
  },
)
UserSchema.index(
  { authEmail: 1 },
  {
    unique: true,
    partialFilterExpression: { authEmail: { $type: 'string' } },
  },
)

/* ------------------------------ Cart -------------------------------- */

const CartItemSchema = new Schema(
  {
    slug: { type: String, required: true },
    qty: { type: Number, required: true, min: 1, max: 50 },
    itemType: {
      type: String,
      enum: ['standard', 'custom-hamper'],
      default: 'standard',
    },
    hamperConfigSlug: { type: String },
    addonSlugs: {
      type: [
        {
          slug: { type: String, required: true },
          qty: { type: Number, required: true, min: 1, max: 10 },
        },
      ],
      default: undefined,
    },
    personalisation: {
      giftNote: { type: String, default: '' },
      recipientName: { type: String, default: '' },
      senderName: { type: String, default: '' },
    },
    substitutionPreference: {
      type: String,
      enum: ['confirm-whatsapp', 'artist-choice'],
    },
  },
  { _id: false },
)

export const CartSchema = new Schema(
  {
    uid: { type: String, required: true, unique: true },
    items: { type: [CartItemSchema], default: [] },
    giftNote: { type: String, default: '' },
    substitutionPreference: {
      type: String,
      enum: ['confirm-whatsapp', 'artist-choice'],
      default: 'confirm-whatsapp',
    },
    couponCode: { type: String, default: '' },
  },
  { timestamps: true },
)
CartSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 })

/* ---------------------------- Wishlist ------------------------------ */

export const WishlistSchema = new Schema(
  {
    uid: { type: String, required: true, unique: true },
    slugs: { type: [String], default: [] },
  },
  { timestamps: true },
)

/* ---------------------- Newsletter Subscriber ----------------------- */

export const NewsletterSubscriberSchema = new Schema(
  {
    contact: { type: String, required: true, unique: true, trim: true, lowercase: true },
    channel: { type: String, enum: ['email', 'whatsapp'], required: true },
    name: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['subscribed', 'unsubscribed'],
      default: 'subscribed',
      index: true,
    },
    source: { type: String, default: 'footer' },
  },
  { timestamps: true },
)
NewsletterSubscriberSchema.index({ createdAt: -1 })

/* ------------------------ Contact Inquiry --------------------------- */

export const ContactInquirySchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, default: '', trim: true },
    message: { type: String, required: true, trim: true },
    channel: { type: String, enum: ['web', 'whatsapp'], default: 'web' },
    status: {
      type: String,
      enum: ['new', 'responded', 'closed'],
      default: 'new',
      index: true,
    },
  },
  { timestamps: true },
)
ContactInquirySchema.index({ createdAt: -1 })
