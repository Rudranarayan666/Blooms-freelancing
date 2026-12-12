import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { processShiprocketWebhook } from '@/backend/shipping/shipment-service'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`webhook_sr_${ip}`, 300, 60 * 1000)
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

  const tokenHeader = req.headers.get('x-api-key')

  try {
    const result = await processShiprocketWebhook({ rawBody, tokenHeader })
    return apiSuccess(result)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/webhooks/shiprocket] error:', error)
    return apiError('Webhook processing failed', 500, 'WEBHOOK_ERROR')
  }
}
