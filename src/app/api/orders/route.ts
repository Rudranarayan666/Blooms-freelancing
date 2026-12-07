import { getCustomerSession } from '@/backend/auth/customer-auth'
import { apiError, apiSuccess } from '@/backend/http/api-response'
import { getOrdersByCustomer } from '@/backend/orders/order-service'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  try {
    const orders = await getOrdersByCustomer(session.uid, session.phone)
    return apiSuccess({ orders })
  } catch (error) {
    console.error('[api/orders] GET error:', error)
    return apiError('Failed to fetch orders', 500, 'ORDERS_ERROR')
  }
}
