import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { hamperCalculateSchema } from '@/backend/validation/schemas'
import { validateAndPriceHamper } from '@/backend/catalog/hamper-service'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`hamper_calc_${ip}`, 40, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many requests. Please slow down.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 32 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = hamperCalculateSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid hamper configuration',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const quote = await validateAndPriceHamper(parsed.data)
    return apiSuccess({
      quote: {
        configSlug: quote.configSlug,
        baseSlug: quote.baseProduct.slug,
        baseName: quote.baseProduct.name,
        basePrice: quote.basePrice,
        addons: quote.addons.map((a) => ({
          slug: a.product.slug,
          name: a.product.name,
          quantity: a.quantity,
          unitPrice: a.product.price,
          lineTotal: a.lineTotal,
        })),
        addonsSubtotal: quote.addonsSubtotal,
        packagingFee: quote.packagingFee,
        bundleDiscount: quote.bundleDiscount,
        unitPrice: quote.unitPrice,
        quantity: quote.quantity,
        totalPrice: quote.totalPrice,
        hamperDetails: quote.hamperDetails,
        personalisation: quote.personalisation,
        substitutionPreference: quote.substitutionPreference,
      },
    })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/hampers/calculate] POST error:', error)
    return apiError('Failed to calculate hamper quote', 500, 'HAMPER_ERROR')
  }
}
