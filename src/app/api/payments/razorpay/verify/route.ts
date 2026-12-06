import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { isDbEnabled, isRazorpayEnabled } from '@/config/env'
import { getCustomerSession } from '@/server/auth/customer-auth'
import { connectToDatabase } from '@/server/database/mongodb'
import { OrderModel } from '@/server/database/models'
import { getClientIp, rateLimit } from '@/server/security/rate-limit'
import { isAllowedOrigin } from '@/server/validation/schemas'
import { verifyRazorpayPaymentSignature } from '@/lib/razorpay-verify'
import { decrementTrackedStock } from '@/server/services/checkout-service'
import type { OrderItem } from '@/types/order'

const verifySchema = z.object({
  orderNumber: z.string().trim().min(1).max(60),
  razorpay_order_id: z.string().trim().min(1).max(120),
  razorpay_payment_id: z.string().trim().min(1).max(120),
  razorpay_signature: z.string().trim().min(1).max(256),
})

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    if (!isRazorpayEnabled() || !isDbEnabled()) {
      return NextResponse.json({ error: 'Razorpay or order database not configured' }, { status: 503 })
    }

    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const ip = getClientIp(req.headers)
    if (!rateLimit(`rzp_verify_${session.uid}_${ip}`, 20, 5 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many verification attempts.' }, { status: 429 })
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

    await connectToDatabase()
    // Atomically lock paymentStatus transition so concurrent verify + webhook never double-decrement stock.
    const previous = await OrderModel.findOneAndUpdate(
      {
        orderNumber: parsed.data.orderNumber,
        razorpayOrderId: parsed.data.razorpay_order_id,
        'customer.uid': session.uid,
        paymentStatus: { $nin: ['paid', 'refunded'] },
        status: { $ne: 'cancelled' },
      },
      {
        $set: {
          paymentStatus: 'paid',
          razorpayPaymentId: parsed.data.razorpay_payment_id,
        },
      },
      { new: false },
    )

    if (previous) {
      if (previous.status === 'pending') {
        await OrderModel.updateOne(
          { _id: previous._id, status: 'pending' },
          { $set: { status: 'confirmed' } },
        )
      }
      await decrementTrackedStock((previous.items ?? []) as OrderItem[])
      revalidatePath('/admin/dashboard/orders')
      revalidatePath('/admin/dashboard')
      revalidatePath('/account')
      return NextResponse.json({ ok: true, orderNumber: parsed.data.orderNumber })
    }

    const existing = await OrderModel.findOne({
      orderNumber: parsed.data.orderNumber,
      razorpayOrderId: parsed.data.razorpay_order_id,
      'customer.uid': session.uid,
    })
      .select('paymentStatus status')
      .lean()

    if (!existing) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }
    if (existing.status === 'cancelled') {
      return NextResponse.json({ error: 'This order was cancelled.' }, { status: 409 })
    }

    return NextResponse.json({ ok: true, orderNumber: parsed.data.orderNumber })
  } catch (err) {
    console.error('[razorpay/verify] error:', err)
    return NextResponse.json({ error: 'Verification failed' }, { status: 500 })
  }
}
