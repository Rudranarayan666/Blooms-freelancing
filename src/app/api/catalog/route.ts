import { apiError, apiSuccess } from '@/backend/http/api-response'
import { queryCatalogPaginated } from '@/backend/catalog/catalog-service'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { catalogQuerySchema } from '@/backend/validation/schemas'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`catalog_${ip}`, 60, 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many catalog requests. Please slow down.', 429, 'RATE_LIMITED')
  }

  try {
    const { searchParams } = new URL(req.url)
    const rawParams = Object.fromEntries(searchParams.entries())
    const parsed = catalogQuerySchema.safeParse(rawParams)
    if (!parsed.success) {
      return apiError(
        parsed.error.issues[0]?.message || 'Invalid catalog query parameters',
        400,
        'VALIDATION_ERROR',
      )
    }

    const result = await queryCatalogPaginated(parsed.data)
    return apiSuccess(result)
  } catch (error) {
    console.error('[api/catalog] GET error:', error)
    return apiError('Failed to fetch catalog', 500, 'CATALOG_ERROR')
  }
}
