import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isDbEnabled, isRazorpayEnabled } from '@/config/env'
import { getCustomerSession } from '@/server/auth/customer-auth'
import { connectToDatabase } from '@/server/database/mongodb'
import { OrderModel } from '@/server/database/models'
import { isAllowedOrigin } from '@/server/validation/schemas'
import { verifyRazorpayPaymentSignature } from '@/lib/razorpay-verify'
import { decrementTrackedStock } from '@/server/services/checkout-service'
import type { OrderItem } from '@/types/order'

const verifySchema = z.object({
  orderNumber: z.string().trim().min(1),
  razorpay_order_id: z.string().trim().min(1),
  razorpay_payment_id: z.string().trim().min(1),
  razorpay_signature: z.string().trim().min(1),
})

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    if (!isRazorpayEnabled()) {
      return NextResponse.json({ error: 'Razorpay not configured' }, { status: 503 })
    }

    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const rawBody = await req.json().catch(() => null)
    const parsed = verifySchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payment confirmation payload' }, { status: 400 })
    }

    const valid = verifyRazorpayPaymentSignature(
      parsed.data.razorpay_order_id,
      parsed.data.razorpay_payment_id,
      parsed.data.razorpay_signature,
      process.env.RAZORPAY_KEY_SECRET!,
    )

    if (!valid) {
      return NextResponse.json({ error: 'Payment signature mismatch' }, { status: 400 })
    }

    if (isDbEnabled()) {
      await connectToDatabase()
      const existing = await OrderModel.findOne({
        orderNumber: parsed.data.orderNumber,
        razorpayOrderId: parsed.data.razorpay_order_id,
        'customer.uid': session.uid,
      })

      if (!existing) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 })
      }

      if (existing.paymentStatus !== 'paid') {
        existing.paymentStatus = 'paid'
        existing.razorpayPaymentId = parsed.data.razorpay_payment_id
        if (existing.status === 'pending') existing.status = 'confirmed'
        await existing.save()
        await decrementTrackedStock((existing.items ?? []) as OrderItem[])
      }
    }

    return NextResponse.json({ ok: true, orderNumber: parsed.data.orderNumber })
  } catch (err) {
    console.error('[razorpay/verify] error:', err)
    return NextResponse.json({ error: 'Verification failed' }, { status: 500 })
  }
}
