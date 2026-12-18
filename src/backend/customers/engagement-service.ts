import mongoose from 'mongoose'
import { cachedFetch, invalidateCacheTags } from '@/backend/cache/ttl-cache'
import { isDbEnabled } from '@/backend/config/env'
import { whatsappLink } from '@/shared/config/site'
import { connectToDatabase } from '@/backend/database/mongodb'
import {
  ContactInquiryModel,
  NewsletterSubscriberModel,
  OrderModel,
  ProductModel,
  ReviewModel,
  UserModel,
} from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'
import { getLiveSiteSettings } from '@/backend/catalog/pricing-service'
import { logAdminAction } from '@/backend/admin/audit-service'
import { deleteCloudinaryAssets, extractCloudinaryPublicId } from '@/backend/media/cloudinary'
import type { ReviewRecord, ReviewStatus } from '@/shared/types/commerce'

function requireDb() {
  if (!isDbEnabled()) {
    throw new AppError('Database is not connected.', 503, 'DB_DISABLED')
  }
}

export async function getApprovedReviewsForProduct(productSlug: string) {
  if (!isDbEnabled()) {
    return { reviews: [] as ReviewRecord[], average: 0, count: 0 }
  }
  return cachedFetch(`reviews:${productSlug}`, 120, ['products', `reviews:${productSlug}`], async () => {
    await connectToDatabase()
    const [docs, agg] = await Promise.all([
      ReviewModel.find({ productSlug, status: 'approved' })
        .select('-__v -uid')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      ReviewModel.aggregate<{ avg: number; count: number }>([
        { $match: { productSlug, status: 'approved' } },
        { $group: { _id: '$productSlug', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
      ]),
    ])

    const reviews: ReviewRecord[] = docs.map((d) => ({
      id: String(d._id),
      productSlug: d.productSlug,
      customerName: d.customerName,
      rating: d.rating,
      title: d.title ?? '',
      comment: d.comment,
      images: d.images ?? [],
      verifiedPurchase: Boolean(d.verifiedPurchase),
      status: d.status as ReviewStatus,
      createdAt: (d.createdAt ? new Date(d.createdAt) : new Date()).toISOString(),
    }))

    const count = agg[0]?.count ?? reviews.length
    const average = agg[0]?.avg
      ? Number(agg[0].avg.toFixed(2))
      : reviews.length > 0
        ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(2))
        : 0

    return { reviews, average, count }
  })
}

export async function recalculateProductRating(productSlug: string) {
  if (!isDbEnabled()) return
  await connectToDatabase()
  const stats = await ReviewModel.aggregate<{ avg: number; count: number }>([
    { $match: { productSlug, status: 'approved' } },
    { $group: { _id: '$productSlug', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ])
  const avg = stats[0]?.avg ? Number(stats[0].avg.toFixed(2)) : 0
  const count = stats[0]?.count ?? 0
  await ProductModel.updateOne(
    { slug: productSlug },
    { $set: { ratingAvg: avg, ratingCount: count } },
  )
}

export async function submitProductReview(params: {
  uid: string
  customerName: string
  productSlug: string
  rating: number
  title: string
  comment: string
  images: string[]
}): Promise<ReviewRecord> {
  requireDb()
  await connectToDatabase()

  const customerDoc = await UserModel.findOne({ uid: params.uid }).select('isBlocked status').lean()
  if (customerDoc?.isBlocked || customerDoc?.status === 'blocked' || customerDoc?.status === 'deleted') {
    throw new AppError('Your account has been restricted from submitting reviews.', 403, 'ACCOUNT_BLOCKED')
  }

  const product = await ProductModel.findOne({
    slug: params.productSlug,
    active: { $ne: false },
  })
    .select('slug')
    .lean()

  if (!product) {
    throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND')
  }

  const [verifiedOrder, settings] = await Promise.all([
    OrderModel.exists({
      'customer.uid': params.uid,
      'items.slug': params.productSlug,
      status: { $in: ['confirmed', 'preparing', 'ready-for-dispatch', 'out-for-delivery', 'delivered'] },
    }),
    getLiveSiteSettings(),
  ])

  const status: ReviewStatus = settings.reviewsRequireApproval ? 'pending' : 'approved'

  const previous = await ReviewModel.findOne({ uid: params.uid, productSlug: params.productSlug })
    .select('images')
    .lean<{ images?: string[] }>()

  const doc = await ReviewModel.findOneAndUpdate(
    { uid: params.uid, productSlug: params.productSlug },
    {
      $set: {
        customerName: params.customerName,
        rating: params.rating,
        title: params.title,
        comment: params.comment,
        images: params.images,
        verifiedPurchase: Boolean(verifiedOrder),
        status,
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean()

  if (previous?.images?.length) {
    const nextSet = new Set(params.images)
    const expectedCloud = process.env.CLOUDINARY_CLOUD_NAME?.trim() || undefined
    const orphanIds = previous.images
      .filter((u) => !nextSet.has(u))
      .map((u) => extractCloudinaryPublicId(u, expectedCloud))
      .filter((id): id is string => Boolean(id && id.startsWith('bloom-blossom/reviews/')))
    if (orphanIds.length > 0) {
      await deleteCloudinaryAssets(orphanIds).catch(() => null)
    }
  }

  if (status === 'approved') {
    await recalculateProductRating(params.productSlug)
    invalidateCacheTags(['products', `reviews:${params.productSlug}`])
  }

  return {
    id: String(doc._id),
    productSlug: doc.productSlug,
    customerName: doc.customerName,
    rating: doc.rating,
    title: doc.title ?? '',
    comment: doc.comment,
    images: doc.images ?? [],
    verifiedPurchase: Boolean(doc.verifiedPurchase),
    status: doc.status as ReviewStatus,
    createdAt: (doc.createdAt ? new Date(doc.createdAt) : new Date()).toISOString(),
  }
}

export async function moderateReview(params: {
  reviewId: string
  status: ReviewStatus
  adminNote?: string
  ip?: string
}) {
  requireDb()
  if (!mongoose.isValidObjectId(params.reviewId)) {
    throw new AppError('Invalid review ID.', 400, 'INVALID_REVIEW_ID')
  }
  await connectToDatabase()

  const updated = await ReviewModel.findByIdAndUpdate(
    params.reviewId,
    { $set: { status: params.status, adminNote: params.adminNote ?? '' } },
    { returnDocument: 'after', runValidators: true },
  ).lean()

  if (!updated) {
    throw new AppError('Review not found.', 404, 'REVIEW_NOT_FOUND')
  }

  await recalculateProductRating(updated.productSlug)
  invalidateCacheTags(['products', `reviews:${updated.productSlug}`])
  await logAdminAction({
    action: 'review.moderate',
    entityType: 'review',
    entityId: params.reviewId,
    summary: `Marked review on "${updated.productSlug}" as ${params.status}`,
    ip: params.ip,
  })

  return updated
}

export async function subscribeNewsletter(input: {
  contact: string
  channel: 'email' | 'whatsapp'
  name?: string
  source?: string
}) {
  requireDb()
  await connectToDatabase()

  const normalized =
    input.channel === 'email'
      ? input.contact.trim().toLowerCase()
      : `+91${input.contact.replace(/\D/g, '').slice(-10)}`

  const existing = await NewsletterSubscriberModel.findOne({ contact: normalized }).lean()
  if (existing?.status === 'unsubscribed') {
    throw new AppError(
      'This contact previously opted out. Please use a different contact or message us on WhatsApp to re-enable notifications.',
      409,
      'SUBSCRIBER_OPTED_OUT',
    )
  }

  const doc = await NewsletterSubscriberModel.findOneAndUpdate(
    { contact: normalized },
    {
      $set: {
        contact: normalized,
        channel: input.channel,
        name: input.name?.trim() || '',
        status: 'subscribed',
        source: input.source || 'footer',
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean()

  return {
    id: String(doc._id),
    contact: doc.contact,
    channel: doc.channel,
    status: doc.status,
  }
}

export async function unsubscribeNewsletter(contact: string) {
  requireDb()
  await connectToDatabase()
  const clean = contact.trim().toLowerCase()
  await NewsletterSubscriberModel.updateOne(
    { contact: clean },
    { $set: { status: 'unsubscribed' } },
  )
  return { unsubscribed: true }
}

export async function submitContactInquiry(input: {
  name: string
  phone: string
  email?: string
  message: string
  channel: 'web' | 'whatsapp'
}) {
  const settings = await getLiveSiteSettings()
  const composedText = `Hi Bloom Blossom! My name is ${input.name} (${input.phone}). ${input.message}`
  const waUrl = `https://wa.me/91${settings.contactPhone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(composedText)}`
    || whatsappLink(composedText)

  let inquiryId: string | undefined
  if (isDbEnabled()) {
    await connectToDatabase()
    const created = await ContactInquiryModel.create({
      name: input.name,
      phone: input.phone,
      email: input.email || '',
      message: input.message,
      channel: input.channel,
      status: 'new',
    })
    inquiryId = String(created._id)
  }

  return {
    inquiryId,
    whatsappUrl: waUrl,
  }
}
