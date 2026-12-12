import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { getCustomerOrderTracking } from '@/backend/shipping/shipment-service'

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
  const rl = await distributedRateLimit(`track_${session.uid}_${ip}`, 30, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many tracking requests. Please wait a moment.', 429, 'RATE_LIMITED')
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
    const tracking = await getCustomerOrderTracking(cleanOrderNumber, session.uid, session.phone)
    return apiSuccess({
      tracking,
      ...tracking,
      trackingStatus: tracking.shipmentStatus,
      activities: tracking.trackingEvents,
    })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/orders/[orderNumber]/track] GET error:', error)
    return apiError('Failed to retrieve order tracking', 500, 'TRACKING_ERROR')
  }
}
