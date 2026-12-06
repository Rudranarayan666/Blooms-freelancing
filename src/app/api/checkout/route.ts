import { NextResponse } from 'next/server'
import { isDbEnabled } from '@/config/env'
import { createOrder, upsertCustomerAddress } from '@/server/services/order-service'
import {
  releaseTrackedStock,
  reserveTrackedStock,
  verifyAndPriceCartItems,
} from '@/server/services/checkout-service'
import { getCustomerSession } from '@/server/auth/customer-auth'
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

    if (!isDbEnabled()) {
      return NextResponse.json(
        { error: 'Order database is not configured right now. Please place your order via WhatsApp.' },
        { status: 503 },
      )
    }

    const ip = getClientIp(req.headers)
    if (!rateLimit(`checkout_${session.uid}_${ip}`, 10, 5 * 60 * 1000)) {
      return NextResponse.json(
        { error: 'Too many checkout attempts. Please wait a moment.' },
        { status: 429 },
      )
    }

    const rawBody = await req.json().catch(() => null)
    const parsed = checkoutPayloadSchema.safeParse(rawBody)
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid checkout payload'
      return NextResponse.json({ error: firstIssue }, { status: 400 })
    }

    const calc = await verifyAndPriceCartItems(parsed.data.items)
    if (!calc.ok) {
      return NextResponse.json({ error: calc.error }, { status: calc.status })
    }

    const reservation = await reserveTrackedStock(calc.items)
    if (!reservation.ok) {
      return NextResponse.json({ error: reservation.error }, { status: 409 })
    }

    let order
    try {
      order = await createOrder({
        items: calc.items,
        subtotal: calc.subtotal,
        shippingFee: calc.shippingFee,
        totalAmount: calc.totalAmount,
        customer: {
          ...parsed.data.customer,
          phone: session.phone ?? undefined,
          uid: session.uid,
        },
        paymentMethod: 'prepaid-whatsapp',
        paymentStatus: 'pending',
      })
    } catch (createErr) {
      await releaseTrackedStock(reservation.reserved)
      throw createErr
    }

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
