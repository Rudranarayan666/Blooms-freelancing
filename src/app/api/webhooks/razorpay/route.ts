import { NextResponse } from 'next/server'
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
    const rzpOrderId = parsed.payload?.payment?.entity?.order_id
    const rzpPaymentId = parsed.payload?.payment?.entity?.id

    if (!rzpOrderId) {
      return NextResponse.json({ received: true })
    }

    await connectToDatabase()
    const order = await OrderModel.findOne({ razorpayOrderId: rzpOrderId })
    if (!order) {
      return NextResponse.json({ received: true })
    }

    if (parsed.event === 'payment.captured' && order.paymentStatus !== 'paid') {
      order.paymentStatus = 'paid'
      if (rzpPaymentId) order.razorpayPaymentId = rzpPaymentId
      if (order.status === 'pending') order.status = 'confirmed'
      await order.save()
      await decrementTrackedStock((order.items ?? []) as OrderItem[])
    } else if (parsed.event === 'payment.failed' && order.paymentStatus === 'pending') {
      order.paymentStatus = 'failed'
      await order.save()
    } else if (parsed.event === 'refund.processed') {
      order.paymentStatus = 'refunded'
      await order.save()
    }

    return NextResponse.json({ received: true })
  } catch (err) {
    console.error('[webhooks/razorpay] error:', err)
    return NextResponse.json({ error: 'Webhook processing error' }, { status: 500 })
  }
}
