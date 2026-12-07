import { apiError, apiSuccess } from '@/backend/http/api-response'
import { queryCatalogPaginated } from '@/backend/catalog/catalog-service'
import { catalogQuerySchema } from '@/backend/validation/schemas'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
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
