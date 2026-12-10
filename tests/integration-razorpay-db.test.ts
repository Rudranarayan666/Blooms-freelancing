import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'crypto'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectToDatabase } from '../src/backend/database/mongodb'
import {
  OrderModel,
  PaymentModel,
  ProductModel,
  WebhookEventModel,
} from '../src/backend/database/models'
import { processRazorpayWebhook } from '../src/backend/payment/payment-service'

dotenv.config({ path: '.env.local' })

const hasDb = Boolean(process.env.MONGODB_URI)

test(
  'Razorpay webhook captures payment once, deduplicates duplicate events, and prevents double processing',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now()
    const orderNumber = `BBTEST${suffix}`
    const rzpOrderId = `order_test_${suffix}`
    const rzpPaymentId = `pay_test_${suffix}`
    const eventId = `evt_test_${suffix}`
    const prevWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET
    process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_xyz'

    await connectToDatabase()
    await WebhookEventModel.init()
    try {
      await OrderModel.create({
        orderNumber,
        items: [{ slug: 'single-red-rose', name: 'Single Red Rose', price: 149, quantity: 2 }],
        subtotal: 298,
        discountAmount: 0,
        shippingFee: 79,
        totalAmount: 377,
        customer: {
          name: 'Test Buyer',
          uid: `uid_test_${suffix}`,
          phone: '+919999999999',
          address: '104 Halima Apt',
          city: 'Thane',
          pincode: '400612',
        },
        paymentMethod: 'razorpay',
        paymentStatus: 'pending',
        razorpayOrderId: rzpOrderId,
        status: 'pending',
      })

      await PaymentModel.create({
        orderNumber,
        uid: `uid_test_${suffix}`,
        provider: 'razorpay',
        razorpayOrderId: rzpOrderId,
        amount: 377,
        amountPaise: 37700,
        currency: 'INR',
        status: 'created',
      })

      const rawBody = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: rzpPaymentId,
              order_id: rzpOrderId,
              amount: 37700,
              method: 'upi',
            },
          },
        },
      })
      const sig = createHmac('sha256', 'test_webhook_secret_xyz').update(rawBody).digest('hex')

      // Tampered signature must fail with 401
      await assert.rejects(
        () => processRazorpayWebhook({ rawBody, signature: 'bad_sig', eventIdHeader: eventId }),
        /Invalid webhook signature/,
      )

      // First valid webhook processes payment and confirms order
      const first = await processRazorpayWebhook({
        rawBody,
        signature: sig,
        eventIdHeader: eventId,
      })
      assert.equal(first.duplicate, false)
      assert.equal(first.handled, true)

      const updatedOrder = await OrderModel.findOne({ orderNumber }).lean()
      assert.equal(updatedOrder?.paymentStatus, 'paid')
      assert.equal(updatedOrder?.status, 'confirmed')
      assert.equal(updatedOrder?.razorpayPaymentId, rzpPaymentId)

      // Duplicate webhook event returns duplicate=true idempotently
      const second = await processRazorpayWebhook({
        rawBody,
        signature: sig,
        eventIdHeader: eventId,
      })
      assert.equal(second.duplicate, true)
      assert.equal(second.handled, false)
    } finally {
      await Promise.all([
        OrderModel.deleteOne({ orderNumber }),
        PaymentModel.deleteOne({ razorpayOrderId: rzpOrderId }),
        WebhookEventModel.deleteOne({ provider: 'razorpay', eventId }),
        ProductModel.findOne({ slug: '__nonexistent__' }),
      ])
      process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhookSecret
      await mongoose.disconnect()
    }
  },
)
