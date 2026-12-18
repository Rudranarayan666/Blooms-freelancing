import mongoose, { type InferSchemaType, type Model } from 'mongoose'
import {
  CategorySchema,
  CouponSchema,
  HamperConfigSchema,
  ProductSchema,
  ReviewSchema,
} from './schemas/catalog'
import {
  CartSchema,
  ContactInquirySchema,
  NewsletterSubscriberSchema,
  UserSchema,
  WishlistSchema,
} from './schemas/customer'
import {
  OrderSchema,
  PaymentSchema,
  ShipmentSchema,
  WebhookEventSchema,
} from './schemas/commerce'
import {
  AdminAuditLogSchema,
  AdminUserSchema,
  AuthAuditLogSchema,
  EmailOtpChallengeSchema,
  OAuthTransactionSchema,
  OtpChallengeSchema,
  PendingGoogleLinkSchema,
  RateLimitSchema,
  RevokedSubjectSchema,
  RevokedTokenSchema,
  SiteContentSchema,
  SiteSettingsSchema,
  SmsMonthlyQuotaSchema,
} from './schemas/operations'

export type CategoryDoc = InferSchemaType<typeof CategorySchema>
export type ProductDoc = InferSchemaType<typeof ProductSchema>
export type HamperConfigDoc = InferSchemaType<typeof HamperConfigSchema>
export type CouponDoc = InferSchemaType<typeof CouponSchema>
export type ReviewDoc = InferSchemaType<typeof ReviewSchema>

export type UserDoc = InferSchemaType<typeof UserSchema>
export type CartDoc = InferSchemaType<typeof CartSchema>
export type WishlistDoc = InferSchemaType<typeof WishlistSchema>
export type NewsletterSubscriberDoc = InferSchemaType<typeof NewsletterSubscriberSchema>
export type ContactInquiryDoc = InferSchemaType<typeof ContactInquirySchema>

export type OrderDoc = InferSchemaType<typeof OrderSchema>
export type PaymentDoc = InferSchemaType<typeof PaymentSchema>
export type WebhookEventDoc = InferSchemaType<typeof WebhookEventSchema>
export type ShipmentDoc = InferSchemaType<typeof ShipmentSchema>

export type SiteContentDoc = InferSchemaType<typeof SiteContentSchema>
export type SiteSettingsDoc = InferSchemaType<typeof SiteSettingsSchema>
export type AdminUserDoc = InferSchemaType<typeof AdminUserSchema>
export type AdminAuditLogDoc = InferSchemaType<typeof AdminAuditLogSchema>
export type RateLimitDoc = InferSchemaType<typeof RateLimitSchema>
export type RevokedTokenDoc = InferSchemaType<typeof RevokedTokenSchema>
export type RevokedSubjectDoc = InferSchemaType<typeof RevokedSubjectSchema>
export type OtpChallengeDoc = InferSchemaType<typeof OtpChallengeSchema>
export type EmailOtpChallengeDoc = InferSchemaType<typeof EmailOtpChallengeSchema>
export type OAuthTransactionDoc = InferSchemaType<typeof OAuthTransactionSchema>
export type PendingGoogleLinkDoc = InferSchemaType<typeof PendingGoogleLinkSchema>
export type SmsMonthlyQuotaDoc = InferSchemaType<typeof SmsMonthlyQuotaSchema>
export type AuthAuditLogDoc = InferSchemaType<typeof AuthAuditLogSchema>

export const CategoryModel: Model<CategoryDoc> =
  mongoose.models.Category || mongoose.model('Category', CategorySchema)

export const ProductModel: Model<ProductDoc> =
  mongoose.models.Product || mongoose.model('Product', ProductSchema)

export const HamperConfigModel: Model<HamperConfigDoc> =
  mongoose.models.HamperConfig || mongoose.model('HamperConfig', HamperConfigSchema)

export const CouponModel: Model<CouponDoc> =
  mongoose.models.Coupon || mongoose.model('Coupon', CouponSchema)

export const ReviewModel: Model<ReviewDoc> =
  mongoose.models.Review || mongoose.model('Review', ReviewSchema)

export const UserModel: Model<UserDoc> =
  mongoose.models.User || mongoose.model('User', UserSchema)

export const CartModel: Model<CartDoc> =
  mongoose.models.Cart || mongoose.model('Cart', CartSchema)

export const WishlistModel: Model<WishlistDoc> =
  mongoose.models.Wishlist || mongoose.model('Wishlist', WishlistSchema)

export const NewsletterSubscriberModel: Model<NewsletterSubscriberDoc> =
  mongoose.models.NewsletterSubscriber ||
  mongoose.model('NewsletterSubscriber', NewsletterSubscriberSchema)

export const ContactInquiryModel: Model<ContactInquiryDoc> =
  mongoose.models.ContactInquiry || mongoose.model('ContactInquiry', ContactInquirySchema)

export const OrderModel: Model<OrderDoc> =
  mongoose.models.Order || mongoose.model('Order', OrderSchema)

export const PaymentModel: Model<PaymentDoc> =
  mongoose.models.Payment || mongoose.model('Payment', PaymentSchema)

export const WebhookEventModel: Model<WebhookEventDoc> =
  mongoose.models.WebhookEvent || mongoose.model('WebhookEvent', WebhookEventSchema)

export const ShipmentModel: Model<ShipmentDoc> =
  mongoose.models.Shipment || mongoose.model('Shipment', ShipmentSchema)

export const SiteContentModel: Model<SiteContentDoc> =
  mongoose.models.SiteContent || mongoose.model('SiteContent', SiteContentSchema)

export const SiteSettingsModel: Model<SiteSettingsDoc> =
  mongoose.models.SiteSettings || mongoose.model('SiteSettings', SiteSettingsSchema)

export const AdminUserModel: Model<AdminUserDoc> =
  mongoose.models.AdminUser || mongoose.model('AdminUser', AdminUserSchema)

export const AdminAuditLogModel: Model<AdminAuditLogDoc> =
  mongoose.models.AdminAuditLog || mongoose.model('AdminAuditLog', AdminAuditLogSchema)

export const RateLimitModel: Model<RateLimitDoc> =
  mongoose.models.RateLimit || mongoose.model('RateLimit', RateLimitSchema)

export const RevokedTokenModel: Model<RevokedTokenDoc> =
  mongoose.models.RevokedToken || mongoose.model('RevokedToken', RevokedTokenSchema)

export const RevokedSubjectModel: Model<RevokedSubjectDoc> =
  mongoose.models.RevokedSubject || mongoose.model('RevokedSubject', RevokedSubjectSchema)

export const OtpChallengeModel: Model<OtpChallengeDoc> =
  mongoose.models.OtpChallenge || mongoose.model('OtpChallenge', OtpChallengeSchema)

export const EmailOtpChallengeModel: Model<EmailOtpChallengeDoc> =
  mongoose.models.EmailOtpChallenge ||
  mongoose.model('EmailOtpChallenge', EmailOtpChallengeSchema)

export const OAuthTransactionModel: Model<OAuthTransactionDoc> =
  mongoose.models.OAuthTransaction || mongoose.model('OAuthTransaction', OAuthTransactionSchema)

export const PendingGoogleLinkModel: Model<PendingGoogleLinkDoc> =
  mongoose.models.PendingGoogleLink || mongoose.model('PendingGoogleLink', PendingGoogleLinkSchema)

export const SmsMonthlyQuotaModel: Model<SmsMonthlyQuotaDoc> =
  mongoose.models.SmsMonthlyQuota || mongoose.model('SmsMonthlyQuota', SmsMonthlyQuotaSchema)

export const AuthAuditLogModel: Model<AuthAuditLogDoc> =
  mongoose.models.AuthAuditLog || mongoose.model('AuthAuditLog', AuthAuditLogSchema)
