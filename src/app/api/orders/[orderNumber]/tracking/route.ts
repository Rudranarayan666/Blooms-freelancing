import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { getCustomerOrderTracking } from '@/backend/shipping/shipment-service'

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
    const tracking = await getCustomerOrderTracking(orderNumber, session.uid, session.phone)
    return apiSuccess({ tracking })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/orders/[orderNumber]/tracking] GET error:', error)
    return apiError('Failed to retrieve order tracking', 500, 'TRACKING_ERROR')
  }
}
