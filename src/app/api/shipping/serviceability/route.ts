import { z } from 'zod'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { checkDeliveryServiceability } from '@/backend/shipping/shipment-service'

export const dynamic = 'force-dynamic'

const querySchema = z.object({
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
  weightGrams: z.coerce.number().int().min(100).max(20_000).optional().default(500),
})

export async function GET(req: Request) {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`serviceability_${ip}`, 30, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many serviceability requests.', 429, 'RATE_LIMITED')
  }

  const { searchParams } = new URL(req.url)
  const parsed = querySchema.safeParse(Object.fromEntries(searchParams.entries()))
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid pincode',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const result = await checkDeliveryServiceability(
      parsed.data.pincode,
      parsed.data.weightGrams,
    )
    return apiSuccess({ serviceability: result })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/shipping/serviceability] GET error:', error)
    return apiError('Unable to check serviceability right now', 500, 'SHIPPING_ERROR')
  }
}
