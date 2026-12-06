import { NextResponse } from 'next/server'
import { getProducts, getSiteContent } from '@/server/services/catalog-service'
import { getClientIp, rateLimit } from '@/server/security/rate-limit'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const ip = getClientIp(req.headers)
  if (!rateLimit(`store_config_${ip}`, 120, 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }

  const [content, products] = await Promise.all([getSiteContent(), getProducts()])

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
      image: p.images[0] || '/products/red-rose-bouquet.png',
    }
  }

  return NextResponse.json(
    {
      deliveryFee: content.deliveryFee ?? 0,
      freeDeliveryAbove: content.freeDeliveryAbove ?? 999,
      contactPhone: content.contactPhone,
      catalogBySlug,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
