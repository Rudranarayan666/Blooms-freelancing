import { getCustomerSession } from '@/backend/auth/customer-auth'
import { apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { getOrdersByCustomer } from '@/backend/orders/order-service'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`orders_list_${session.uid}_${ip}`, 40, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many order requests.', 429, 'RATE_LIMITED')
  }
  try {
    const orders = await getOrdersByCustomer(session.uid, session.phone)
    return apiSuccess({ orders })
  } catch (error) {
    console.error('[api/orders] GET error:', error)
    return apiError('Failed to fetch orders', 500, 'ORDERS_ERROR')
  }
}
