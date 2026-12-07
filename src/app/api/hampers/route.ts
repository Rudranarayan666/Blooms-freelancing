import { apiError, apiSuccess } from '@/backend/http/api-response'
import { getHamperCatalogOptions } from '@/backend/catalog/hamper-service'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const data = await getHamperCatalogOptions()
    return apiSuccess(data)
  } catch (error) {
    console.error('[api/hampers] GET error:', error)
    return apiError('Failed to load hamper builder options', 500, 'HAMPER_ERROR')
  }
}
