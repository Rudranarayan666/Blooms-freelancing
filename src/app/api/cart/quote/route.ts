import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { pricingQuoteSchema } from '@/backend/validation/schemas'
import { priceCartItems } from '@/backend/orders/cart-wishlist-service'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`cart_quote_${ip}`, 40, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many quote requests.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 64 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = pricingQuoteSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid pricing quote payload',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const session = await getCustomerSession().catch(() => null)
    const quote = await priceCartItems({
      items: parsed.data.items,
      pincode: parsed.data.pincode,
      couponCode: parsed.data.couponCode,
      uid: session?.uid,
      requestedOnlineAmount: parsed.data.requestedOnlineAmount,
    })
    return apiSuccess({ quote, ...quote })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/cart/quote] POST error:', error)
    return apiError('Failed to calculate cart quote', 500, 'QUOTE_ERROR')
  }
}
