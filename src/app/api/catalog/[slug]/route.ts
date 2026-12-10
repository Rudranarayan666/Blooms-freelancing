import { apiError, apiSuccess } from '@/backend/http/api-response'
import { getProductBySlug, getRelatedProducts } from '@/backend/catalog/catalog-service'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { ReviewModel } from '@/backend/database/models'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'

export const dynamic = 'force-dynamic'

const SLUG_RE = /^[a-z0-9-]{1,120}$/

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`catalog_slug_${ip}`, 90, 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many requests. Please slow down.', 429, 'RATE_LIMITED')
  }

  try {
    const { slug } = await context.params
    if (!SLUG_RE.test(slug)) {
      return apiError('Invalid product slug', 400, 'INVALID_SLUG')
    }
    const product = await getProductBySlug(slug)
    if (!product) {
      return apiError('Product not found', 404, 'PRODUCT_NOT_FOUND')
    }

    const [related, reviews] = await Promise.all([
      getRelatedProducts(product),
      isDbEnabled()
        ? (async () => {
            await connectToDatabase()
            return ReviewModel.find({ productSlug: slug, status: 'approved' })
              .select('customerName rating title comment images verifiedPurchase createdAt')
              .sort({ createdAt: -1 })
              .limit(20)
              .lean()
          })()
        : Promise.resolve([]),
    ])

    return apiSuccess({
      product,
      related,
      reviews: reviews.map((r) => ({
        id: String(r._id),
        customerName: r.customerName,
        rating: r.rating,
        title: r.title,
        comment: r.comment,
        images: r.images ?? [],
        verifiedPurchase: Boolean(r.verifiedPurchase),
        createdAt: (r.createdAt ? new Date(r.createdAt) : new Date()).toISOString(),
      })),
    })
  } catch (error) {
    console.error('[api/catalog/[slug]] GET error:', error)
    return apiError('Failed to load product', 500, 'CATALOG_ERROR')
  }
}
