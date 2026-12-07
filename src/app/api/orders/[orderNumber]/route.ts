import { getCustomerSession } from '@/backend/auth/customer-auth'
import { apiError, apiSuccess } from '@/backend/http/api-response'
import { getOrderByNumberForCustomer } from '@/backend/orders/order-service'

export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  try {
    const { orderNumber } = await context.params
    const order = await getOrderByNumberForCustomer(orderNumber, session.uid, session.phone)
    if (!order) {
      return apiError('Order not found', 404, 'ORDER_NOT_FOUND')
    }
    return apiSuccess({ order })
  } catch (error) {
    console.error('[api/orders/[orderNumber]] GET error:', error)
    return apiError('Failed to fetch order details', 500, 'ORDER_ERROR')
  }
}
