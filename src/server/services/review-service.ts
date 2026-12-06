import 'server-only'
import { connectToDatabase } from '@/server/database/mongodb'
import { OrderModel, ReviewModel } from '@/server/database/models'
import { isDbEnabled } from '@/config/env'
import { uploadImage } from '@/server/integrations/cloudinary'
import type { ProductReview, ReviewStatus } from '@/types/catalog'

type RawReviewDoc = {
  _id: unknown
  productSlug: string
  customerName: string
  rating: number
  title?: string | null
  comment: string
  imageUrl?: string | null
  verifiedPurchase?: boolean | null
  status?: string | null
  createdAt?: Date | string | null
}

function toReview(doc: RawReviewDoc): ProductReview {
  return {
    id: String(doc._id),
    productSlug: String(doc.productSlug),
    customerName: String(doc.customerName),
    rating: Math.max(1, Math.min(5, Number(doc.rating) || 5)),
    title: String(doc.title ?? ''),
    comment: String(doc.comment),
    ...(doc.imageUrl ? { imageUrl: String(doc.imageUrl) } : {}),
    verifiedPurchase: Boolean(doc.verifiedPurchase),
    status: ((doc.status as ReviewStatus) || 'pending') as ReviewStatus,
    createdAt: (doc.createdAt ? new Date(doc.createdAt) : new Date()).toISOString(),
  }
}

export async function getApprovedReviewsForProduct(productSlug: string): Promise<ProductReview[]> {
  if (!isDbEnabled()) return []
  try {
    await connectToDatabase()
    const docs = await ReviewModel.find({ productSlug, status: 'approved' })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean<RawReviewDoc[]>()
    return docs.map(toReview)
  } catch (error) {
    console.error('[reviews] getApprovedReviewsForProduct error:', error)
    return []
  }
}

export async function getAllReviewsForAdmin(): Promise<ProductReview[]> {
  if (!isDbEnabled()) return []
  try {
    await connectToDatabase()
    const docs = await ReviewModel.find({})
      .sort({ createdAt: -1 })
      .limit(200)
      .lean<RawReviewDoc[]>()
    return docs.map(toReview)
  } catch (error) {
    console.error('[reviews] getAllReviewsForAdmin error:', error)
    return []
  }
}

export async function submitCustomerReview(input: {
  uid: string
  productSlug: string
  customerName: string
  rating: number
  title: string
  comment: string
  imageUrl?: string
}): Promise<ProductReview> {
  if (!isDbEnabled()) {
    throw new Error('Reviews database is not configured.')
  }
  await connectToDatabase()

  // Verify server-side whether this signed-in customer paid for or received this product.
  const matchingOrder = await OrderModel.findOne({
    'customer.uid': input.uid,
    'items.slug': input.productSlug,
    $or: [{ paymentStatus: 'paid' }, { status: 'delivered' }],
  })
    .select('_id')
    .lean()

  const rawImg = (input.imageUrl || '').trim()
  const finalImageUrl = rawImg.startsWith('data:')
    ? await uploadImage(rawImg, 'bloom-blossom/reviews')
    : rawImg

  // One editable review per customer per product; resubmitting resets to 'pending' moderation.
  const saved = await ReviewModel.findOneAndUpdate(
    { uid: input.uid, productSlug: input.productSlug },
    {
      $set: {
        customerName: input.customerName.trim(),
        rating: Math.max(1, Math.min(5, input.rating)),
        title: input.title.trim(),
        comment: input.comment.trim(),
        imageUrl: finalImageUrl,
        verifiedPurchase: Boolean(matchingOrder),
        status: 'pending',
      },
    },
    { upsert: true, new: true },
  ).lean<RawReviewDoc>()

  return toReview(saved!)
}

export async function moderateReviewStatus(
  reviewId: string,
  status: ReviewStatus,
): Promise<boolean> {
  if (!isDbEnabled()) return false
  await connectToDatabase()
  const res = await ReviewModel.findByIdAndUpdate(reviewId, { $set: { status } }, { new: true })
  return Boolean(res)
}

export async function deleteReviewById(reviewId: string): Promise<boolean> {
  if (!isDbEnabled()) return false
  await connectToDatabase()
  const res = await ReviewModel.deleteOne({ _id: reviewId })
  return (res.deletedCount ?? 0) > 0
}
