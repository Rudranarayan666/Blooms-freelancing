import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { isAllowedOrigin } from '@/backend/security/request-guards'
import { buildReorderCartPayload } from '@/backend/customers/customer-service'

export const dynamic = 'force-dynamic'

export async function POST(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  if (!isAllowedOrigin(req)) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }

  try {
    const { orderNumber } = await context.params
    const result = await buildReorderCartPayload(orderNumber, session.uid, session.phone)
    return apiSuccess(result)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/orders/[orderNumber]/reorder] POST error:', error)
    return apiError('Failed to prepare reorder', 500, 'REORDER_ERROR')
  }
}
