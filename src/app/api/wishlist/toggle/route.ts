import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { wishlistToggleSchema } from '@/backend/validation/schemas'
import { toggleCustomerWishlistItem } from '@/backend/orders/cart-wishlist-service'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }

  const bodyResult = await readBoundedJson(req, 8 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = wishlistToggleSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid wishlist toggle payload',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const wishlist = await toggleCustomerWishlistItem(session.uid, parsed.data.slug)
    return apiSuccess({ wishlist })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/wishlist/toggle] POST error:', error)
    return apiError('Failed to update wishlist', 500, 'WISHLIST_ERROR')
  }
}
