import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { wishlistSyncSchema } from '@/backend/validation/schemas'
import {
  getCustomerWishlist,
  setCustomerWishlist,
} from '@/backend/orders/cart-wishlist-service'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  try {
    const wishlist = await getCustomerWishlist(session.uid)
    return apiSuccess({ wishlist })
  } catch (error) {
    console.error('[api/wishlist] GET error:', error)
    return apiError('Failed to load wishlist', 500, 'WISHLIST_ERROR')
  }
}

export async function PUT(req: Request) {
  if (!isAllowedOrigin(req)) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }

  const bodyResult = await readBoundedJson(req, 32 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = wishlistSyncSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid wishlist payload',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const wishlist = await setCustomerWishlist(session.uid, parsed.data.slugs)
    return apiSuccess({ wishlist })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/wishlist] PUT error:', error)
    return apiError('Failed to sync wishlist', 500, 'WISHLIST_ERROR')
  }
}
