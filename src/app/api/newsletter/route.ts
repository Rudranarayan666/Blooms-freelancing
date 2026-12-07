import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { newsletterSubscribeSchema } from '@/backend/validation/schemas'
import {
  subscribeNewsletter,
  unsubscribeNewsletter,
} from '@/backend/customers/engagement-service'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`newsletter_${ip}`, 10, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many subscription attempts. Please wait.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 8 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = newsletterSubscribeSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid newsletter contact',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const subscription = await subscribeNewsletter(parsed.data)
    return apiSuccess({ subscription }, 201)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/newsletter] POST error:', error)
    return apiError('Failed to subscribe', 500, 'NEWSLETTER_ERROR')
  }
}

export async function DELETE(req: Request) {
  if (!isAllowedOrigin(req)) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const bodyResult = await readBoundedJson<{ contact?: string }>(req, 4 * 1024)
  if (!bodyResult.ok || !bodyResult.data.contact) {
    return apiError('Valid contact is required.', 400, 'VALIDATION_ERROR')
  }
  try {
    const result = await unsubscribeNewsletter(bodyResult.data.contact)
    return apiSuccess(result)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/newsletter] DELETE error:', error)
    return apiError('Failed to unsubscribe', 500, 'NEWSLETTER_ERROR')
  }
}
