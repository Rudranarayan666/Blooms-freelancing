import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { contactInquirySchema } from '@/backend/validation/schemas'
import { submitContactInquiry } from '@/backend/customers/engagement-service'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`contact_${ip}`, 10, 10 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many inquiry requests. Please message us on WhatsApp directly.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = contactInquirySchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid inquiry submission',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const result = await submitContactInquiry(parsed.data)
    return apiSuccess(result, 201)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/contact] POST error:', error)
    return apiError('Failed to submit inquiry', 500, 'CONTACT_ERROR')
  }
}
