import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { isDbEnabled, isRazorpayWebhookEnabled } from '@/config/env'
import { connectToDatabase } from '@/server/database/mongodb'
import { OrderModel } from '@/server/database/models'
import { verifyRazorpayWebhookSignature } from '@/lib/razorpay-verify'
import { decrementTrackedStock } from '@/server/services/checkout-service'
import type { OrderItem } from '@/types/order'

type WebhookPayload = {
  event?: string
  payload?: {
    payment?: {
      entity?: {
        id?: string
        order_id?: string
        amount?: number
        currency?: string
      }
    }
  }
}

export async function POST(req: Request) {
  try {
    if (!isRazorpayWebhookEnabled()) {
      return NextResponse.json({ error: 'Webhook secret not configured' }, { status: 503 })
    }

    const signature = req.headers.get('x-razorpay-signature') ?? ''
    const rawBody = await req.text()

    if (!verifyRazorpayWebhookSignature(rawBody, signature, process.env.RAZORPAY_WEBHOOK_SECRET!)) {
      return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 400 })
    }

    if (!isDbEnabled()) {
      return NextResponse.json({ received: true })
    }

    const parsed = JSON.parse(rawBody) as WebhookPayload
    const paymentEntity = parsed.payload?.payment?.entity
    const rzpOrderId = paymentEntity?.order_id
    const rzpPaymentId = paymentEntity?.id

    if (!rzpOrderId) {
      return NextResponse.json({ received: true })
    }

    await connectToDatabase()

    if (parsed.event === 'payment.captured') {
      const existing = await OrderModel.findOne({ razorpayOrderId: rzpOrderId })
        .select('totalAmount subtotal paymentStatus status')
        .lean()
      if (!existing) {
        return NextResponse.json({ received: true })
      }
      const expectedPaise = Math.round((existing.totalAmount ?? existing.subtotal ?? 0) * 100)
      if (
        typeof paymentEntity?.amount === 'number' &&
        expectedPaise > 0 &&
        paymentEntity.amount !== expectedPaise
      ) {
        console.error('[webhooks/razorpay] amount mismatch:', {
          rzpOrderId,
          expectedPaise,
          captured: paymentEntity.amount,
        })
        return NextResponse.json({ error: 'Payment amount mismatch' }, { status: 400 })
      }

      const lockedPrev = await OrderModel.findOneAndUpdate(
        {
          razorpayOrderId: rzpOrderId,
          paymentStatus: { $nin: ['paid', 'refunded'] },
          status: { $ne: 'cancelled' },
        },
        {
          $set: {
            paymentStatus: 'paid',
            ...(rzpPaymentId ? { razorpayPaymentId: rzpPaymentId } : {}),
          },
        },
        { new: false },
      )
      if (lockedPrev) {
        if (lockedPrev.status === 'pending') {
          await OrderModel.updateOne(
            { _id: lockedPrev._id, status: 'pending' },
            { $set: { status: 'confirmed' } },
          )
        }
        await decrementTrackedStock((lockedPrev.items ?? []) as OrderItem[])
        revalidatePath('/admin/dashboard/orders')
        revalidatePath('/admin/dashboard')
        revalidatePath('/account')
      }
    } else if (parsed.event === 'payment.failed') {
      await OrderModel.updateOne(
        { razorpayOrderId: rzpOrderId, paymentStatus: 'pending' },
        { $set: { paymentStatus: 'failed' } },
      )
      revalidatePath('/admin/dashboard/orders')
    } else if (parsed.event === 'refund.processed') {
      await OrderModel.updateOne(
        { razorpayOrderId: rzpOrderId, paymentStatus: 'paid' },
        { $set: { paymentStatus: 'refunded' } },
      )
      revalidatePath('/admin/dashboard/orders')
      revalidatePath('/admin/dashboard')
      revalidatePath('/account')
    }

    return NextResponse.json({ received: true })
  } catch (err) {
    console.error('[webhooks/razorpay] error:', err)
    return NextResponse.json({ error: 'Webhook processing error' }, { status: 500 })
  }
}
