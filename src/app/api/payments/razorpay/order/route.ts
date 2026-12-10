import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { razorpayCreateOrderSchema } from '@/backend/validation/schemas'
import { createRazorpayOrderForExistingOrder } from '@/backend/payment/payment-service'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`rzp_order_${session.uid}_${ip}`, 15, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many payment attempts. Please wait.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = razorpayCreateOrderSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid orderNumber', 400, 'VALIDATION_ERROR')
  }

  try {
    const razorpay = await createRazorpayOrderForExistingOrder({
      orderNumber: parsed.data.orderNumber,
      uid: session.uid,
    })
    return apiSuccess({ razorpay })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/payments/razorpay/order] POST error:', error)
    return apiError('Failed to create Razorpay payment order', 500, 'RAZORPAY_ERROR')
  }
}
