import { NextResponse } from 'next/server'
import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { readBoundedJson } from '@/backend/security/request-guards'
import { checkoutPayloadSchema, isAllowedOrigin } from '@/backend/validation/schemas'
import { createPrepaidOrderAndMaybeRazorpay } from '@/backend/payment/payment-service'
import { isDbEnabled, isProduction } from '@/backend/config/env'

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (isProduction() && !isDbEnabled()) {
      return NextResponse.json({ error: 'Order service unavailable' }, { status: 503 })
    }

    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const ip = getClientIp(req.headers)
    const rl = await distributedRateLimit(`checkout_${session.uid}_${ip}`, 10, 5 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many checkout attempts. Please wait a moment.' },
        { status: 429 },
      )
    }

    const bodyResult = await readBoundedJson(req, 64 * 1024)
    if (!bodyResult.ok) {
      return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status })
    }

    const parsed = checkoutPayloadSchema.safeParse(bodyResult.data)
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid checkout payload'
      return NextResponse.json({ error: firstIssue }, { status: 400 })
    }

    const result = await createPrepaidOrderAndMaybeRazorpay({
      uid: session.uid,
      phone: session.phone,
      items: parsed.data.items,
      customer: parsed.data.customer,
      couponCode: parsed.data.couponCode,
      idempotencyKey: parsed.data.idempotencyKey,
      personalisation: parsed.data.personalisation,
      substitutionPreference: parsed.data.substitutionPreference,
      requestedOnlineAmount: parsed.data.requestedOnlineAmount,
      requestedPaymentMethod: parsed.data.paymentMethod,
    })

    return NextResponse.json({
      ok: true,
      orderNumber: result.orderNumber,
      subtotal: result.order.subtotal,
      discountAmount: result.order.discountAmount ?? 0,
      shippingFee: result.order.shippingFee ?? 0,
      totalAmount: result.order.totalAmount ?? result.order.subtotal,
      paymentMethod: result.order.paymentMethod,
      paymentLedgerStatus: result.order.paymentLedgerStatus ?? 'UNPAID',
      isPartialPaymentOrder: Boolean(result.order.isPartialPaymentOrder),
      onlineAdvanceExpected: result.order.onlineAdvanceExpected,
      outstandingBalance: result.order.outstandingBalance ?? 0,
      razorpay: result.razorpay,
    })
  } catch (err) {
    if (err instanceof AppError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status })
    }
    console.error('[checkout] error:', err)
    return NextResponse.json({ error: 'Failed to create order' }, { status: 500 })
  }
}
