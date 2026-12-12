import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { contactInquirySchema } from '@/backend/validation/schemas'
import { verifyTurnstileToken } from '@/backend/security/turnstile'
import { submitContactInquiry } from '@/backend/customers/engagement-service'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`contact_${ip}`, 6, 10 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many inquiry requests. Please message us on WhatsApp directly.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson<Record<string, unknown>>(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  // Silently ignore automated spam submissions that populate the hidden honeypot field
  if (typeof bodyResult.data?.website === 'string' && bodyResult.data.website.trim().length > 0) {
    return apiSuccess({ whatsappUrl: '' }, 201)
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
    await verifyTurnstileToken(bodyResult.data?.turnstileToken, ip)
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
