import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { isDbEnabled } from '@/config/env'
import { getCustomerSession } from '@/server/auth/customer-auth'
import { getClientIp, rateLimit } from '@/server/security/rate-limit'
import { customerReviewInputSchema, isAllowedOrigin } from '@/server/validation/schemas'
import {
  getApprovedReviewsForProduct,
  submitCustomerReview,
} from '@/server/services/review-service'
import { getProductBySlug } from '@/server/services/catalog-service'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const slug = (searchParams.get('slug') || '').trim().slice(0, 120)
    if (!slug) {
      return NextResponse.json({ error: 'Product slug is required' }, { status: 400 })
    }
    const reviews = await getApprovedReviewsForProduct(slug)
    return NextResponse.json({ reviews })
  } catch (err) {
    console.error('[reviews] GET error:', err)
    return NextResponse.json({ error: 'Failed to load reviews' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json(
        { error: 'Please sign in with your mobile OTP to submit a product review.' },
        { status: 401 },
      )
    }

    if (!isDbEnabled()) {
      return NextResponse.json(
        { error: 'Reviews require database connectivity to be enabled.' },
        { status: 503 },
      )
    }

    const ip = getClientIp(req.headers)
    if (!rateLimit(`review_${session.uid}_${ip}`, 10, 15 * 60 * 1000)) {
      return NextResponse.json(
        { error: 'Too many review submissions. Please wait a few minutes.' },
        { status: 429 },
      )
    }

    const rawBody = await req.json().catch(() => null)
    const parsed = customerReviewInputSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid review submission' },
        { status: 400 },
      )
    }

    const product = await getProductBySlug(parsed.data.productSlug)
    if (!product) {
      return NextResponse.json({ error: 'Product not found' }, { status: 404 })
    }

    const saved = await submitCustomerReview({
      uid: session.uid,
      productSlug: product.slug,
      customerName: parsed.data.customerName,
      rating: parsed.data.rating,
      title: parsed.data.title,
      comment: parsed.data.comment,
      imageUrl: parsed.data.imageUrl,
    })

    revalidatePath('/admin/dashboard/reviews')
    revalidatePath('/admin/dashboard')

    return NextResponse.json({
      ok: true,
      review: saved,
      message: 'Thank you! Your review has been submitted for studio moderation.',
    })
  } catch (err) {
    console.error('[reviews] POST error:', err)
    return NextResponse.json({ error: 'Failed to save review' }, { status: 500 })
  }
}
