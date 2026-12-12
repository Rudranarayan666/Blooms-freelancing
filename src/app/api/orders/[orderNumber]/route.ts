import { getCustomerSession } from '@/backend/auth/customer-auth'
import { apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { getOrderByNumberForCustomer } from '@/backend/orders/order-service'

export const dynamic = 'force-dynamic'

export async function GET(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`order_detail_${session.uid}_${ip}`, 40, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many order requests.', 429, 'RATE_LIMITED')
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
    const order = await getOrderByNumberForCustomer(cleanOrderNumber, session.uid, session.phone)
    if (!order) {
      return apiError('Order not found', 404, 'ORDER_NOT_FOUND')
    }
    return apiSuccess({ order })
  } catch (error) {
    console.error('[api/orders/[orderNumber]] GET error:', error)
    return apiError('Failed to fetch order details', 500, 'ORDER_ERROR')
  }
}
