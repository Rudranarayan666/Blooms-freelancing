import { getCustomerSession } from '@/backend/auth/customer-auth'
import { getCustomerProfile } from '@/backend/customers/customer-service'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { newsletterSubscribeSchema } from '@/backend/validation/schemas'
import { verifyTurnstileToken } from '@/backend/security/turnstile'
import { z } from 'zod'
import {
  subscribeNewsletter,
  unsubscribeNewsletter,
} from '@/backend/customers/engagement-service'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`newsletter_${ip}`, 8, 10 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many subscription attempts. Please wait.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson<Record<string, unknown>>(req, 8 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  // Silently discard automated bot submissions that populate the hidden honeypot field
  if (typeof bodyResult.data?.website === 'string' && bodyResult.data.website.trim().length > 0) {
    return apiSuccess({ subscription: null }, 201)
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
    await verifyTurnstileToken(bodyResult.data?.turnstileToken, ip)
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
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`newsletter_unsub_${session.uid}_${ip}`, 10, 10 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many unsubscribe attempts. Please wait.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 4 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'VALIDATION_ERROR')
  }
  const deleteParsed = z
    .object({ contact: z.string().trim().min(5).max(160) })
    .safeParse(bodyResult.data)
  if (!deleteParsed.success) {
    return apiError('Valid contact is required.', 400, 'VALIDATION_ERROR')
  }

  try {
    const rawContact = deleteParsed.data.contact
    const profile = await getCustomerProfile(session.uid, session.phone)
    const cleanTargetDigits = rawContact.replace(/\D/g, '').slice(-10)
    const sessionDigits = (session.phone || '').replace(/\D/g, '').slice(-10)
    const matchesPhone = Boolean(sessionDigits && cleanTargetDigits === sessionDigits)
    const matchesEmail = Boolean(
      profile.email && rawContact.toLowerCase() === profile.email.trim().toLowerCase(),
    )

    if (!matchesPhone && !matchesEmail) {
      return apiError('You can only unsubscribe your own verified contact details.', 403, 'FORBIDDEN')
    }

    const normalized = rawContact.includes('@')
      ? rawContact.toLowerCase()
      : `+91${cleanTargetDigits}`
    const result = await unsubscribeNewsletter(normalized)
    return apiSuccess(result)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/newsletter] DELETE error:', error)
    return apiError('Failed to unsubscribe', 500, 'NEWSLETTER_ERROR')
  }
}
