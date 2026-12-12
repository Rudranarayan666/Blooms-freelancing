import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin } from '@/backend/security/request-guards'
import { buildReorderCartPayload } from '@/backend/customers/customer-service'

export const dynamic = 'force-dynamic'

export async function POST(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`reorder_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many reorder requests.', 429, 'RATE_LIMITED')
  }

  try {
    const { orderNumber } = await context.params
    let cleanOrderNumber = ''
    try {
      cleanOrderNumber = decodeURIComponent(orderNumber || '').trim()
    } catch {
      return apiError('Invalid order number', 400, 'INVALID_ORDER_NUMBER')
    }
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(cleanOrderNumber)) {
      return apiError('Invalid order number', 400, 'INVALID_ORDER_NUMBER')
    }
    const result = await buildReorderCartPayload(cleanOrderNumber, session.uid, session.phone)
    return apiSuccess(result)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/orders/[orderNumber]/reorder] POST error:', error)
    return apiError('Failed to prepare reorder', 500, 'REORDER_ERROR')
  }
}
