import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { substitutionApprovalSchema } from '@/backend/validation/schemas'
import { updateCustomerSubstitutionResponse } from '@/backend/customers/customer-service'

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
  const rl = await distributedRateLimit(`substitution_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many substitution requests.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 8 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = substitutionApprovalSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid substitution response',
      400,
      'VALIDATION_ERROR',
    )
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
    const substitutionRecord = await updateCustomerSubstitutionResponse({
      orderNumber: cleanOrderNumber,
      uid: session.uid,
      phone: session.phone,
      approved: parsed.data.approved,
      note: parsed.data.note,
    })
    return apiSuccess({ substitutionRecord })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/orders/[orderNumber]/substitution] POST error:', error)
    return apiError('Failed to record substitution preference', 500, 'SUBSTITUTION_ERROR')
  }
}
