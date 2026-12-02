import { NextResponse } from 'next/server'
import { createOrder, upsertCustomerAddress } from '@/server/services/order-service'
import { getCustomerSession } from '@/server/auth/customer-auth'
import { getLiveProductForCheckout } from '@/server/services/catalog-service'
import { getClientIp, rateLimit } from '@/server/security/rate-limit'
import { checkoutPayloadSchema, isAllowedOrigin } from '@/server/validation/schemas'

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const ip = getClientIp(req.headers)
    if (!rateLimit(`checkout_${session.uid}_${ip}`, 10, 5 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many checkout attempts. Please wait a moment.' }, { status: 429 })
    }

    const rawBody = await req.json().catch(() => null)
    const parsed = checkoutPayloadSchema.safeParse(rawBody)
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid checkout payload'
      return NextResponse.json({ error: firstIssue }, { status: 400 })
    }

    // Aggregate quantities by slug so duplicate line items cannot bypass stock limits.
    const aggregatedBySlug = new Map<string, number>()
    for (const item of parsed.data.items) {
      aggregatedBySlug.set(item.slug, (aggregatedBySlug.get(item.slug) ?? 0) + item.qty)
    }

    // Recompute all item prices and subtotal strictly on the server.
    const verifiedItems = []
    let subtotal = 0

    for (const [slug, totalQty] of aggregatedBySlug) {
      if (totalQty > 50) {
        return NextResponse.json({ error: `Maximum quantity per product is 50 ("${slug}").` }, { status: 400 })
      }
      const product = await getLiveProductForCheckout(slug)
      if (!product) {
        return NextResponse.json({ error: `Product "${slug}" not found.` }, { status: 400 })
      }
      if (product.inStock === false) {
        return NextResponse.json({ error: `"${product.name}" is currently out of stock.` }, { status: 400 })
      }
      if (typeof product.stockQuantity === 'number' && product.stockQuantity > 0 && totalQty > product.stockQuantity) {
        return NextResponse.json(
          { error: `Only ${product.stockQuantity} left for "${product.name}".` },
          { status: 400 },
        )
      }

      verifiedItems.push({
        slug: product.slug,
        name: product.name,
        price: product.price,
        quantity: totalQty,
        image: product.images[0] || '/products/red-rose-bouquet.png',
      })
      subtotal += product.price * totalQty
    }

    const order = await createOrder({
      items: verifiedItems,
      subtotal,
      customer: {
        ...parsed.data.customer,
        phone: session.phone ?? undefined,
        uid: session.uid,
      },
      paymentMethod: 'prepaid-whatsapp',
    })

    await upsertCustomerAddress(session.uid, session.phone, parsed.data.customer.name, {
      address: parsed.data.customer.address,
      city: parsed.data.customer.city,
      pincode: parsed.data.customer.pincode,
    })

    return NextResponse.json({ orderNumber: order.orderNumber })
  } catch (err) {
    console.error('[checkout] error:', err)
    return NextResponse.json({ error: 'Failed to create order' }, { status: 500 })
  }
}
