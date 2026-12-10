import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'crypto'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectToDatabase } from '../src/backend/database/mongodb'
import {
  OrderModel,
  PaymentModel,
  WebhookEventModel,
} from '../src/backend/database/models'
import { processRazorpayWebhook } from '../src/backend/payment/payment-service'

dotenv.config({ path: '.env.local' })

const hasDb = Boolean(process.env.MONGODB_URI)

type FetchCall = { url: string; method?: string }

test(
  'payment.authorized webhook captures the payment and confirms the order',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now()
    const orderNumber = `BBAUTH${suffix}`
    const rzpOrderId = `order_auth_${suffix}`
    const rzpPaymentId = `pay_auth_${suffix}`
    const eventId = `evt_auth_${suffix}`
    const webhookSecret = 'test_webhook_secret_authorized'

    const prevKeyId = process.env.RAZORPAY_KEY_ID
    const prevKeySecret = process.env.RAZORPAY_KEY_SECRET
    const prevWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET
    process.env.RAZORPAY_KEY_ID = 'rzp_test_webhook'
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_webhook_secret'
    process.env.RAZORPAY_WEBHOOK_SECRET = webhookSecret

    const originalFetch = globalThis.fetch
    const calls: FetchCall[] = []
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, method: init?.method })

      if (init?.method === 'GET' && url.endsWith(`/payments/${rzpPaymentId}`)) {
        return new Response(
          JSON.stringify({
            id: rzpPaymentId,
            entity: 'payment',
            amount: 14900,
            currency: 'INR',
            status: 'authorized',
            order_id: rzpOrderId,
            method: 'upi',
            captured: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (init?.method === 'POST' && url.endsWith(`/payments/${rzpPaymentId}/capture`)) {
        return new Response(
          JSON.stringify({
            id: rzpPaymentId,
            entity: 'payment',
            amount: 14900,
            currency: 'INR',
            status: 'captured',
            order_id: rzpOrderId,
            method: 'upi',
            captured: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      return new Response(JSON.stringify({ error: { description: 'unexpected call' } }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      })
    }) as typeof fetch

    await connectToDatabase()
    try {
      await OrderModel.create({
        orderNumber,
        items: [{ slug: 'webhook-rose', name: 'Webhook Rose', price: 149, quantity: 1 }],
        subtotal: 149,
        totalAmount: 149,
        customer: { name: 'Webhook Buyer', uid: `uid_auth_${suffix}`, pincode: '400612' },
        paymentMethod: 'razorpay',
        paymentStatus: 'pending',
        razorpayOrderId: rzpOrderId,
        status: 'pending',
      })
      await PaymentModel.create({
        orderNumber,
        uid: `uid_auth_${suffix}`,
        provider: 'razorpay',
        razorpayOrderId: rzpOrderId,
        amount: 149,
        amountPaise: 14900,
        currency: 'INR',
        status: 'created',
      })

      const rawBody = JSON.stringify({
        event: 'payment.authorized',
        payload: {
          payment: {
            entity: {
              id: rzpPaymentId,
              order_id: rzpOrderId,
              amount: 14900,
              method: 'upi',
            },
          },
        },
      })
      const signature = createHmac('sha256', webhookSecret).update(rawBody).digest('hex')

      const result = await processRazorpayWebhook({ rawBody, signature, eventIdHeader: eventId })
      assert.equal(result.handled, true)

      assert.equal(
        calls.filter((call) => call.method === 'POST' && call.url.endsWith('/capture')).length,
        1,
        'the authorized payment must be captured exactly once',
      )

      const order = await OrderModel.findOne({ orderNumber }).lean()
      assert.equal(order?.paymentStatus, 'paid')
      assert.equal(order?.status, 'confirmed')
      assert.equal(order?.razorpayPaymentId, rzpPaymentId)

      const payment = await PaymentModel.findOne({ razorpayOrderId: rzpOrderId }).lean()
      assert.equal(payment?.status, 'captured')
    } finally {
      globalThis.fetch = originalFetch
      await Promise.all([
        OrderModel.deleteOne({ orderNumber }),
        PaymentModel.deleteOne({ razorpayOrderId: rzpOrderId }),
        WebhookEventModel.deleteOne({ provider: 'razorpay', eventId }),
      ])
      process.env.RAZORPAY_KEY_ID = prevKeyId
      process.env.RAZORPAY_KEY_SECRET = prevKeySecret
      process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhookSecret
      await mongoose.disconnect()
    }
  },
)
