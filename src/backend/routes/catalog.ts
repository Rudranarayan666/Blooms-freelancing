import { AppError, apiError, apiSuccess, jsonResponse } from '@/backend/http/api-response'
import {
  getCategories,
  getProductBySlug,
  getProducts,
  getRelatedProducts,
  getSiteContent,
  queryCatalogPaginated,
} from '@/backend/catalog/catalog-service'
import { getActiveHamperConfigs, getHamperCatalogOptions, validateAndPriceHamper } from '@/backend/catalog/hamper-service'
import { getSiteSettings } from '@/backend/catalog/pricing-service'
import { getApprovedReviewsForProduct } from '@/backend/customers/engagement-service'
import { isDbEnabled, isGoogleOAuthEnabled, isMsg91Enabled, isRazorpayEnabled, isResendEnabled } from '@/backend/config/env'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { catalogQuerySchema, hamperCalculateSchema } from '@/backend/validation/schemas'
import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'

const SLUG_RE = /^[a-z0-9-]{1,120}$/

const PUBLIC_CATALOG_CACHE = {
  'Cache-Control': 'public, max-age=30, s-maxage=120, stale-while-revalidate=300',
} as const

const PUBLIC_STATUS_CACHE = {
  'Cache-Control': 'public, max-age=15, s-maxage=30, stale-while-revalidate=60',
} as const

export async function handleCatalogList(req: Request): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`catalog_${ip}`, 60, 60 * 1000, { localOnly: true })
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
    return apiSuccess(result, 200, PUBLIC_CATALOG_CACHE)
  } catch (error) {
    console.error('[api/catalog] GET error:', error)
    return apiError('Failed to fetch catalog', 500, 'CATALOG_ERROR')
  }
}

export async function handleCatalogBySlug(
  req: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`catalog_slug_${ip}`, 90, 60 * 1000, { localOnly: true })
  if (!rl.allowed) {
    return apiError('Too many requests. Please slow down.', 429, 'RATE_LIMITED')
  }

  try {
    const { slug } = await context.params
    if (!SLUG_RE.test(slug)) {
      return apiError('Invalid product slug', 400, 'INVALID_SLUG')
    }
    const product = await getProductBySlug(slug)
    if (!product) {
      return apiError('Product not found', 404, 'PRODUCT_NOT_FOUND')
    }

    const [related, reviewData] = await Promise.all([
      getRelatedProducts(product),
      isDbEnabled()
        ? getApprovedReviewsForProduct(slug)
        : Promise.resolve({ reviews: [], average: 0, count: 0 }),
    ])

    return apiSuccess(
      {
        product,
        related,
        reviews: reviewData.reviews.slice(0, 20),
      },
      200,
      PUBLIC_CATALOG_CACHE,
    )
  } catch (error) {
    console.error('[api/catalog/[slug]] GET error:', error)
    return apiError('Failed to load product', 500, 'CATALOG_ERROR')
  }
}

/**
 * Public build-time static export payload for Cloudflare Pages SSG.
 * Exposes ONLY publishable public catalog fields — never costPrice, secrets, or customer data.
 */
export async function handlePublicCatalogExport(req: Request): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`catalog_export_${ip}`, 60, 60 * 1000, { localOnly: true })
  if (!rl.allowed) {
    return apiError('Too many export requests.', 429, 'RATE_LIMITED')
  }

  try {
    const [products, categories, hamperConfigs, siteContent, settings] = await Promise.all([
      getProducts(),
      getCategories(),
      getActiveHamperConfigs(),
      getSiteContent(),
      getSiteSettings(),
    ])

    return apiSuccess(
      {
        products,
        categories,
        hamperConfigs,
        siteContent,
        settings: {
          storeMode: settings.storeMode,
          maintenanceMessage: settings.maintenanceMessage,
          storeModeReason: settings.storeModeReason,
          customHamperEnabled: settings.customHamperEnabled !== false,
          couponsEnabled: settings.couponsEnabled !== false,
          partialPaymentEnabled: Boolean(settings.partialPaymentEnabled),
          razorpayEnabled: isRazorpayEnabled(),
          showBestSellers: settings.showBestSellers !== false,
          showTestimonials: settings.showTestimonials !== false,
          localShippingFee: settings.localShippingFee,
          freeShippingThresholdLocal: settings.freeShippingThresholdLocal,
          panIndiaShippingFee: settings.panIndiaShippingFee,
          freeShippingThresholdPanIndia: settings.freeShippingThresholdPanIndia,
        },
        exportedAt: new Date().toISOString(),
      },
      200,
      { 'Cache-Control': 'public, max-age=120, s-maxage=300, stale-while-revalidate=600' },
    )
  } catch (error) {
    console.error('[api/catalog/export] GET error:', error)
    return apiError('Failed to export public catalog', 500, 'CATALOG_EXPORT_ERROR')
  }
}

export async function handleHampersList(req: Request): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`hampers_${ip}`, 60, 60 * 1000, { localOnly: true })
  if (!rl.allowed) {
    return apiError('Too many requests. Please slow down.', 429, 'RATE_LIMITED')
  }

  try {
    const data = await getHamperCatalogOptions()
    return apiSuccess(data, 200, PUBLIC_CATALOG_CACHE)
  } catch (error) {
    console.error('[api/hampers] GET error:', error)
    return apiError('Failed to load hamper builder options', 500, 'HAMPER_ERROR')
  }
}

export async function handleHamperCalculate(req: Request): Promise<Response> {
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

export async function handleStoreConfigGet(req: Request): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`store_config_${ip}`, 120, 60 * 1000, { localOnly: true })
  if (!rl.allowed) {
    return jsonResponse({ error: 'Too many requests' }, { status: 429 })
  }

  try {
    const [content, settings, products] = await Promise.all([
      getSiteContent(),
      getSiteSettings(),
      getProducts(),
    ])

    const catalogBySlug: Record<
      string,
      {
        name: string
        price: number
        originalPrice?: number
        inStock: boolean
        stockQuantity: number
        image: string
      }
    > = {}

    for (const p of products) {
      catalogBySlug[p.slug] = {
        name: p.name,
        price: p.price,
        originalPrice: p.originalPrice,
        inStock: p.inStock !== false,
        stockQuantity: p.stockQuantity ?? 0,
        image: p.images[0] || DEFAULT_PRODUCT_IMAGE,
      }
    }

    return jsonResponse(
      {
        deliveryFee: settings.localShippingFee ?? 0,
        freeDeliveryAbove: settings.freeShippingThresholdLocal ?? 999,
        panIndiaShippingFee: settings.panIndiaShippingFee ?? 0,
        freeShippingThresholdPanIndia: settings.freeShippingThresholdPanIndia ?? 0,
        contactPhone: settings.contactPhone || content.contactPhone,
        contactEmail: settings.contactEmail || content.contactEmail,
        storeMode: settings.storeMode,
        maintenanceMessage: settings.maintenanceMessage,
        storeModeReason: settings.storeModeReason,
        couponsEnabled: settings.couponsEnabled !== false,
        partialPaymentEnabled: Boolean(settings.partialPaymentEnabled),
        razorpayEnabled: isRazorpayEnabled(),
        customHamperEnabled: settings.customHamperEnabled !== false,
        catalogBySlug,
      },
      { headers: PUBLIC_STATUS_CACHE },
    )
  } catch (error) {
    console.error('[store-config] unavailable:', error)
    return jsonResponse(
      { error: 'Catalog sync temporarily unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export async function handleStoreStatusGet(req?: Request): Promise<Response> {
  if (req) {
    const ip = getClientIp(req.headers)
    const rl = await distributedRateLimit(`store_status_${ip}`, 120, 60 * 1000, { localOnly: true })
    if (!rl.allowed) {
      return jsonResponse({ error: 'Too many requests' }, { status: 429 })
    }
  }
  const settings = await getSiteSettings()
  return jsonResponse(
    {
      ok: true,
      storeMode: settings.storeMode,
      maintenanceMessage: settings.maintenanceMessage,
      storeModeReason: settings.storeModeReason,
      customHamperEnabled: settings.customHamperEnabled,
      couponsEnabled: settings.couponsEnabled,
      partialPaymentEnabled: Boolean(settings.partialPaymentEnabled),
      razorpayEnabled: isRazorpayEnabled(),
      googleOAuthEnabled: isGoogleOAuthEnabled(),
      emailAuthEnabled: isResendEnabled(),
      msg91Enabled: isMsg91Enabled(),
      contactPhone: settings.contactPhone,
      contactEmail: settings.contactEmail,
      checkedAt: new Date().toISOString(),
    },
    {
      headers: PUBLIC_STATUS_CACHE,
    },
  )
}

export async function handleReviewsGet(req: Request): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`reviews_get_${ip}`, 90, 60 * 1000, { localOnly: true })
  if (!rl.allowed) {
    return apiError('Too many requests. Please slow down.', 429, 'RATE_LIMITED')
  }

  const { searchParams } = new URL(req.url)
  const productSlug = (searchParams.get('productSlug') || searchParams.get('slug') || '').trim()
  if (!productSlug) {
    return apiError('productSlug query parameter is required.', 400, 'MISSING_PRODUCT_SLUG')
  }
  if (!SLUG_RE.test(productSlug)) {
    return apiError('Invalid productSlug.', 400, 'INVALID_PRODUCT_SLUG')
  }
  try {
    const result = await getApprovedReviewsForProduct(productSlug)
    return apiSuccess(result, 200, PUBLIC_CATALOG_CACHE)
  } catch (error) {
    console.error('[api/reviews] GET error:', error)
    return apiError('Failed to load reviews', 500, 'REVIEWS_ERROR')
  }
}
