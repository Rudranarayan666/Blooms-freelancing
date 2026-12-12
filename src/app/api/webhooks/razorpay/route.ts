import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { processRazorpayWebhook } from '@/backend/payment/payment-service'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`webhook_rzp_${ip}`, 300, 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many webhook requests', 429, 'RATE_LIMITED')
  }

  let rawBody: string
  try {
    rawBody = await req.text()
  } catch {
    return apiError('Unable to read webhook body', 400, 'INVALID_BODY')
  }

  if (Buffer.byteLength(rawBody, 'utf8') > 512 * 1024) {
    return apiError('Webhook payload too large', 413, 'PAYLOAD_TOO_LARGE')
  }

  const signature = req.headers.get('x-razorpay-signature')
  const eventIdHeader = req.headers.get('x-razorpay-event-id')

  try {
    const res = await processRazorpayWebhook({
      rawBody,
      signature,
      eventIdHeader,
    })
    return apiSuccess(res)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/webhooks/razorpay] error:', error)
    return apiError('Webhook processing error', 500, 'WEBHOOK_ERROR')
  }
}
