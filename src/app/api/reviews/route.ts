import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { reviewCreateSchema } from '@/backend/validation/schemas'
import {
  getApprovedReviewsForProduct,
  submitProductReview,
} from '@/backend/customers/engagement-service'
import { getCustomerProfile } from '@/backend/customers/customer-service'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`reviews_get_${ip}`, 90, 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many requests. Please slow down.', 429, 'RATE_LIMITED')
  }

  const { searchParams } = new URL(req.url)
  const productSlug = (searchParams.get('productSlug') || searchParams.get('slug') || '').trim()
  if (!productSlug) {
    return apiError('productSlug query parameter is required.', 400, 'MISSING_PRODUCT_SLUG')
  }
  if (!/^[a-z0-9-]{1,120}$/.test(productSlug)) {
    return apiError('Invalid productSlug.', 400, 'INVALID_PRODUCT_SLUG')
  }
  try {
    const result = await getApprovedReviewsForProduct(productSlug)
    return apiSuccess(result)
  } catch (error) {
    console.error('[api/reviews] GET error:', error)
    return apiError('Failed to load reviews', 500, 'REVIEWS_ERROR')
  }
}

export async function POST(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Please sign in to submit a review.', 401, 'UNAUTHORIZED')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`review_submit_${session.uid}_${ip}`, 10, 15 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many review submissions. Please try again later.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const rawBody =
    bodyResult.data && typeof bodyResult.data === 'object'
      ? { ...(bodyResult.data as Record<string, unknown>) }
      : {}
  if (typeof rawBody.imageUrl === 'string' && rawBody.imageUrl.trim() && !Array.isArray(rawBody.images)) {
    rawBody.images = [rawBody.imageUrl.trim()]
  }

  const parsed = reviewCreateSchema.safeParse(rawBody)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid review payload',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const profile = await getCustomerProfile(session.uid, session.phone)
    const suppliedName =
      typeof rawBody.customerName === 'string' && rawBody.customerName.trim().length >= 2
        ? rawBody.customerName.trim().slice(0, 80)
        : ''
    const customerName = suppliedName || profile.name || session.name || 'Verified Customer'
    const review = await submitProductReview({
      uid: session.uid,
      customerName,
      ...parsed.data,
    })
    return apiSuccess({ review }, 201)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/reviews] POST error:', error)
    return apiError('Failed to submit review', 500, 'REVIEWS_ERROR')
  }
}
