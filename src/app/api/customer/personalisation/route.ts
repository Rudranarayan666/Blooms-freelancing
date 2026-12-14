import { z } from 'zod'
import { getCustomerSession } from '@/backend/auth/customer-auth'
import { apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import {
  getCustomerProfile,
  recordCustomerBrowsingView,
} from '@/backend/customers/customer-service'

export const dynamic = 'force-dynamic'

const viewRecordSchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]{1,120}$/),
  category: z.string().trim().max(120).optional().default(''),
})

export async function GET(req: Request) {
  const session = await getCustomerSession()
  if (!session) {
    return apiSuccess({ browsingHistory: [] })
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`pers_get_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many requests', 429, 'RATE_LIMITED')
  }
  const profile = await getCustomerProfile(session.uid, session.phone)
  return apiSuccess({ browsingHistory: profile.browsingHistory ?? [] })
}

export async function POST(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`pers_post_${session.uid}_${ip}`, 40, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Rate limited', 429, 'RATE_LIMITED')
  }
  const body = await readBoundedJson(req, 4096)
  if (!body.ok) {
    return apiError(body.error, body.status, 'INVALID_BODY')
  }
  const parsed = viewRecordSchema.safeParse(body.data)
  if (!parsed.success) {
    return apiError('Invalid product slug', 400, 'VALIDATION_ERROR')
  }
  const history = await recordCustomerBrowsingView(
    session.uid,
    parsed.data.slug,
    parsed.data.category,
  )
  return apiSuccess({ browsingHistory: history })
}
