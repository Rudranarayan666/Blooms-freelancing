import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { cartSyncSchema } from '@/backend/validation/schemas'
import {
  clearCustomerCart,
  getCustomerCart,
  saveCustomerCart,
} from '@/backend/orders/cart-wishlist-service'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`cart_get_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many cart requests. Please slow down.', 429, 'RATE_LIMITED')
  }
  try {
    const cart = await getCustomerCart(session.uid)
    return apiSuccess({ cart })
  } catch (error) {
    console.error('[api/cart] GET error:', error)
    return apiError('Failed to load cart', 500, 'CART_ERROR')
  }
}

export async function PUT(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`cart_sync_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many cart updates. Please slow down.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 64 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = cartSyncSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid cart payload',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const cart = await saveCustomerCart(session.uid, parsed.data)
    return apiSuccess({ cart })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/cart] PUT error:', error)
    return apiError('Failed to save cart', 500, 'CART_ERROR')
  }
}

export async function DELETE(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`cart_clear_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many cart updates. Please slow down.', 429, 'RATE_LIMITED')
  }
  try {
    await clearCustomerCart(session.uid)
    return apiSuccess({ cleared: true })
  } catch (error) {
    console.error('[api/cart] DELETE error:', error)
    return apiError('Failed to clear cart', 500, 'CART_ERROR')
  }
}
