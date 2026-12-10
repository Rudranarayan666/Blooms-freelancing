import { NextResponse } from 'next/server'
import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { getProducts, getSiteContent } from '@/backend/catalog/catalog-service'
import { getSiteSettings } from '@/backend/catalog/pricing-service'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`store_config_${ip}`, 120, 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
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

    return NextResponse.json(
      {
        deliveryFee: content.deliveryFee ?? settings.localShippingFee ?? 0,
        freeDeliveryAbove: content.freeDeliveryAbove ?? settings.freeShippingThresholdLocal ?? 999,
        contactPhone: content.contactPhone || settings.contactPhone,
        catalogBySlug,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    console.error('[store-config] unavailable:', error)
    return NextResponse.json(
      { error: 'Catalog sync temporarily unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
