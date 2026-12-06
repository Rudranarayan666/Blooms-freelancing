import { NextResponse } from 'next/server'
import { isDbEnabled, isRazorpayEnabled } from '@/config/env'
import { getCustomerSession } from '@/server/auth/customer-auth'
import { getClientIp, rateLimit } from '@/server/security/rate-limit'
import { checkoutPayloadSchema, isAllowedOrigin } from '@/server/validation/schemas'
import { verifyAndPriceCartItems } from '@/server/services/checkout-service'
import { createOrder, upsertCustomerAddress } from '@/server/services/order-service'

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    if (!isRazorpayEnabled() || !isDbEnabled()) {
      return NextResponse.json(
        { error: 'Online prepaid payment gateway or order database is not configured.' },
        { status: 503 },
      )
    }

    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const ip = getClientIp(req.headers)
    if (!rateLimit(`rzp_order_${session.uid}_${ip}`, 10, 5 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many payment requests.' }, { status: 429 })
    }

    const rawBody = await req.json().catch(() => null)
    const parsed = checkoutPayloadSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid checkout payload' },
        { status: 400 },
      )
    }

    const calc = await verifyAndPriceCartItems(parsed.data.items)
    if (!calc.ok) {
      return NextResponse.json({ error: calc.error }, { status: calc.status })
    }

    const amountPaise = Math.round(calc.totalAmount * 100)
    if (amountPaise < 100) {
      return NextResponse.json({ error: 'Minimum online payable amount is ₹1.' }, { status: 400 })
    }

    const keyId = process.env.RAZORPAY_KEY_ID!
    const keySecret = process.env.RAZORPAY_KEY_SECRET!

    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: `bb_${Date.now()}`,
      }),
    })

    if (!rzpRes.ok) {
      console.error('[razorpay/order] upstream failure:', await rzpRes.text())
      return NextResponse.json({ error: 'Could not initiate payment.' }, { status: 502 })
    }

    const rzpOrder = (await rzpRes.json()) as { id: string; amount: number; currency: string }
    if (!rzpOrder?.id || rzpOrder.amount !== amountPaise || rzpOrder.currency !== 'INR') {
      console.error('[razorpay/order] unexpected upstream order response:', rzpOrder)
      return NextResponse.json({ error: 'Payment gateway returned invalid order details.' }, { status: 502 })
    }

    const order = await createOrder({
      items: calc.items,
      subtotal: calc.subtotal,
      shippingFee: calc.shippingFee,
      totalAmount: calc.totalAmount,
      customer: {
        ...parsed.data.customer,
        phone: session.phone ?? undefined,
        uid: session.uid,
      },
      paymentMethod: 'razorpay',
      paymentStatus: 'pending',
      razorpayOrderId: rzpOrder.id,
    })

    await upsertCustomerAddress(session.uid, session.phone, parsed.data.customer.name, {
      address: parsed.data.customer.address,
      city: parsed.data.customer.city,
      pincode: parsed.data.customer.pincode,
    })

    return NextResponse.json({
      orderNumber: order.orderNumber,
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      keyId,
    })
  } catch (err) {
    console.error('[razorpay/order] error:', err)
    return NextResponse.json({ error: 'Failed to create payment order' }, { status: 500 })
  }
}
