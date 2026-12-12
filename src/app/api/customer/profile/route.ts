import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { customerProfileUpdateSchema } from '@/backend/validation/schemas'
import { getCustomerProfile, updateCustomerProfile } from '@/backend/customers/customer-service'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`customer_profile_get_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many profile requests.', 429, 'RATE_LIMITED')
  }
  try {
    const profile = await getCustomerProfile(session.uid, session.phone)
    return apiSuccess({ profile })
  } catch (error) {
    console.error('[api/customer/profile] GET error:', error)
    return apiError('Failed to fetch profile', 500, 'PROFILE_ERROR')
  }
}

export async function PATCH(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`customer_profile_patch_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many profile update requests.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = customerProfileUpdateSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid profile update',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const profile = await updateCustomerProfile(session.uid, session.phone, parsed.data)
    return apiSuccess({ profile })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/customer/profile] PATCH error:', error)
    return apiError('Failed to update profile', 500, 'PROFILE_ERROR')
  }
}
