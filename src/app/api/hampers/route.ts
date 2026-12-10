import { apiError, apiSuccess } from '@/backend/http/api-response'
import { getHamperCatalogOptions } from '@/backend/catalog/hamper-service'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`hampers_${ip}`, 60, 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many requests. Please slow down.', 429, 'RATE_LIMITED')
  }

  try {
    const data = await getHamperCatalogOptions()
    return apiSuccess(data)
  } catch (error) {
    console.error('[api/hampers] GET error:', error)
    return apiError('Failed to load hamper builder options', 500, 'HAMPER_ERROR')
  }
}
