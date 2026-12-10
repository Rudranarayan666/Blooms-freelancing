import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { razorpayVerifySchema } from '@/backend/validation/schemas'
import { verifyAndCaptureRazorpayPayment } from '@/backend/payment/payment-service'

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
  const rl = await distributedRateLimit(`rzp_verify_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many verification requests.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = razorpayVerifySchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid verification payload', 400, 'VALIDATION_ERROR')
  }

  try {
    const result = await verifyAndCaptureRazorpayPayment({
      uid: session.uid,
      orderNumber: parsed.data.orderNumber,
      razorpayOrderId: parsed.data.razorpay_order_id,
      razorpayPaymentId: parsed.data.razorpay_payment_id,
      razorpaySignature: parsed.data.razorpay_signature,
    })
    return apiSuccess({
      verified: true,
      alreadyPaid: result.alreadyPaid,
      order: result.order,
    })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/payments/razorpay/verify] POST error:', error)
    return apiError('Failed to verify payment', 500, 'RAZORPAY_VERIFY_ERROR')
  }
}
