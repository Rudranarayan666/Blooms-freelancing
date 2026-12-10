import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'crypto'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectToDatabase } from '../src/backend/database/mongodb'
import {
  AdminAuditLogModel,
  OrderModel,
  PaymentModel,
  ProductModel,
  UserModel,
  WebhookEventModel,
} from '../src/backend/database/models'
import {
  createPrepaidOrderAndMaybeRazorpay,
  issueOrderRefund,
  processRazorpayWebhook,
} from '../src/backend/payment/payment-service'

dotenv.config({ path: '.env.local' })

const hasDb = Boolean(process.env.MONGODB_URI)

/**
 * Connects and waits for the unique indexes the payment flow depends on.
 * Mongoose builds schema indexes in the background; a test that disconnects
 * early would otherwise run without the idempotency and webhook guards.
 */
async function connectWithIndexes() {
  await connectToDatabase()
  await Promise.all([
    OrderModel.init(),
    PaymentModel.init(),
    WebhookEventModel.init(),
    ProductModel.init(),
  ])
}

test.before(async () => {
  if (!hasDb) return
  await connectWithIndexes()
})

test.after(async () => {
  if (!hasDb) return
  await mongoose.disconnect()
})

type FetchCall = { url: string; method?: string; body?: string }

function installFetch(
  handler: (call: FetchCall) => Response,
): { calls: FetchCall[]; restore: () => void } {
  const original = globalThis.fetch
  const calls: FetchCall[] = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: FetchCall = {
      url: String(input),
      method: init?.method,
      body: typeof init?.body === 'string' ? init.body : undefined,
    }
    calls.push(call)
    return handler(call)
  }) as typeof fetch
  return {
    calls,
    restore: () => {
      globalThis.fetch = original
    },
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

test(
  'late Razorpay capture re-reserves released stock and reopens the cancelled order',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now()
    const orderNumber = `BBLATE${suffix}`
    const rzpOrderId = `order_late_${suffix}`
    const rzpPaymentId = `pay_late_${suffix}`
    const eventId = `evt_late_${suffix}`
    const productSlug = `late-stock-${suffix}`
    const prevSecret = process.env.RAZORPAY_WEBHOOK_SECRET
    process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_late'

    try {
      await ProductModel.create({
        slug: productSlug,
        name: 'Late Capture Rose',
        price: 149,
        inStock: true,
        stockQuantity: 3,
        trackInventory: true,
        images: [],
        categories: ['real'],
        active: true,
      })
      await OrderModel.create({
        orderNumber,
        items: [{ slug: productSlug, name: 'Late Capture Rose', price: 149, quantity: 1 }],
        subtotal: 149,
        totalAmount: 149,
        customer: { name: 'Late Buyer', uid: `uid_late_${suffix}`, pincode: '400612' },
        paymentMethod: 'razorpay',
        paymentStatus: 'failed',
        razorpayOrderId: rzpOrderId,
        inventoryReserved: false,
        status: 'cancelled',
      })

      const rawBody = JSON.stringify({
        event: 'payment.captured',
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
      const signature = createHmac('sha256', 'test_webhook_secret_late')
        .update(rawBody)
        .digest('hex')

      await processRazorpayWebhook({ rawBody, signature, eventIdHeader: eventId })

      const order = await OrderModel.findOne({ orderNumber }).lean()
      assert.equal(order?.paymentStatus, 'paid')
      assert.equal(order?.status, 'confirmed')
      assert.equal(order?.refundRequired, false)
      assert.equal(order?.inventoryReserved, true)
      assert.equal(order?.reservedItems?.length, 1)

      const product = await ProductModel.findOne({ slug: productSlug }).lean()
      assert.equal(product?.stockQuantity, 2)
    } finally {
      await Promise.all([
        OrderModel.deleteOne({ orderNumber }),
        ProductModel.deleteOne({ slug: productSlug }),
        WebhookEventModel.deleteOne({ provider: 'razorpay', eventId }),
        PaymentModel.deleteOne({ razorpayOrderId: rzpOrderId }),
      ])
      process.env.RAZORPAY_WEBHOOK_SECRET = prevSecret
    }
  },
)

test(
  'late Razorpay capture flags a refund instead of confirming an order it cannot fulfil',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now() + 1
    const orderNumber = `BBLATEZ${suffix}`
    const rzpOrderId = `order_latez_${suffix}`
    const rzpPaymentId = `pay_latez_${suffix}`
    const eventId = `evt_latez_${suffix}`
    const productSlug = `late-empty-${suffix}`
    const prevSecret = process.env.RAZORPAY_WEBHOOK_SECRET
    process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_late'

    try {
      await ProductModel.create({
        slug: productSlug,
        name: 'Sold Out Rose',
        price: 149,
        inStock: true,
        stockQuantity: 0,
        trackInventory: true,
        images: [],
        categories: ['real'],
        active: true,
      })
      await OrderModel.create({
        orderNumber,
        items: [{ slug: productSlug, name: 'Sold Out Rose', price: 149, quantity: 1 }],
        subtotal: 149,
        totalAmount: 149,
        customer: { name: 'Late Buyer', uid: `uid_latez_${suffix}`, pincode: '400612' },
        paymentMethod: 'razorpay',
        paymentStatus: 'failed',
        razorpayOrderId: rzpOrderId,
        inventoryReserved: false,
        status: 'cancelled',
      })

      const rawBody = JSON.stringify({
        event: 'payment.captured',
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
      const signature = createHmac('sha256', 'test_webhook_secret_late')
        .update(rawBody)
        .digest('hex')

      await processRazorpayWebhook({ rawBody, signature, eventIdHeader: eventId })

      const order = await OrderModel.findOne({ orderNumber }).lean()
      assert.equal(order?.paymentStatus, 'paid')
      assert.equal(order?.status, 'cancelled')
      assert.equal(order?.refundRequired, true)
      assert.equal(order?.inventoryReserved, false)

      const product = await ProductModel.findOne({ slug: productSlug }).lean()
      assert.equal(product?.stockQuantity, 0)
    } finally {
      await Promise.all([
        OrderModel.deleteOne({ orderNumber }),
        ProductModel.deleteOne({ slug: productSlug }),
        WebhookEventModel.deleteOne({ provider: 'razorpay', eventId }),
        PaymentModel.deleteOne({ razorpayOrderId: rzpOrderId }),
      ])
      process.env.RAZORPAY_WEBHOOK_SECRET = prevSecret
    }
  },
)

test(
  'concurrent checkouts with the same idempotency key create exactly one order',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now() + 2
    const productSlug = `idem-rose-${suffix}`
    const uid = `uid_idem_${suffix}`
    const idempotencyKey = `chk_${suffix}`
    const prevKeyId = process.env.RAZORPAY_KEY_ID
    const prevSecret = process.env.RAZORPAY_KEY_SECRET

    delete process.env.RAZORPAY_KEY_ID
    delete process.env.RAZORPAY_KEY_SECRET

    try {
      await ProductModel.create({
        slug: productSlug,
        name: 'Idempotent Rose',
        price: 249,
        inStock: true,
        stockQuantity: 5,
        trackInventory: true,
        images: [],
        categories: ['real'],
        active: true,
      })

      const payload = {
        uid,
        phone: null,
        items: [{ slug: productSlug, qty: 1 }],
        customer: {
          name: 'Race Buyer',
          address: '104 Halima Apt',
          city: 'Thane',
          pincode: '400612',
        },
        idempotencyKey,
      }

      const [first, second] = await Promise.all([
        createPrepaidOrderAndMaybeRazorpay(payload),
        createPrepaidOrderAndMaybeRazorpay(payload),
      ])

      assert.equal(first.orderNumber, second.orderNumber)
      assert.equal(
        await OrderModel.countDocuments({ 'customer.uid': uid, idempotencyKey }),
        1,
      )

      const product = await ProductModel.findOne({ slug: productSlug }).lean()
      assert.equal(product?.stockQuantity, 4)
    } finally {
      const orders = await OrderModel.find({ 'customer.uid': uid }).select('orderNumber').lean()
      await Promise.all([
        OrderModel.deleteMany({ 'customer.uid': uid }),
        PaymentModel.deleteMany({ orderNumber: { $in: orders.map((o) => o.orderNumber) } }),
        ProductModel.deleteOne({ slug: productSlug }),
        UserModel.deleteOne({ uid }),
      ])
      process.env.RAZORPAY_KEY_ID = prevKeyId
      process.env.RAZORPAY_KEY_SECRET = prevSecret
    }
  },
)

test(
  'refund retry reconciles an existing Razorpay refund instead of issuing a second one',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now() + 3
    const orderNumber = `BBRFD${suffix}`
    const rzpOrderId = `order_rfd_${suffix}`
    const rzpPaymentId = `pay_rfd_${suffix}`
    const attemptId = `attempt_${suffix}`
    const prevKeyId = process.env.RAZORPAY_KEY_ID
    const prevSecret = process.env.RAZORPAY_KEY_SECRET
    process.env.RAZORPAY_KEY_ID = 'rzp_test_refund'
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_refund_secret'

    try {
      await OrderModel.create({
        orderNumber,
        items: [{ slug: 'refund-rose', name: 'Refund Rose', price: 500, quantity: 1 }],
        subtotal: 500,
        totalAmount: 500,
        customer: { name: 'Refund Buyer', uid: `uid_rfd_${suffix}`, pincode: '400612' },
        paymentMethod: 'razorpay',
        paymentStatus: 'paid',
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        status: 'confirmed',
      })
      await PaymentModel.create({
        orderNumber,
        uid: `uid_rfd_${suffix}`,
        provider: 'razorpay',
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        amount: 500,
        amountPaise: 50000,
        currency: 'INR',
        status: 'captured',
        refundAttempt: { id: attemptId, amountInr: 200, createdAt: new Date() },
      })

      const stub = installFetch((call) => {
        if (call.method === 'GET' && call.url.endsWith(`/payments/${rzpPaymentId}/refunds`)) {
          return jsonResponse({
            items: [
              {
                id: 'rfnd_recovered',
                entity: 'refund',
                amount: 20000,
                currency: 'INR',
                payment_id: rzpPaymentId,
                status: 'processed',
                notes: { refundAttemptId: attemptId },
              },
            ],
          })
        }
        return jsonResponse({ error: { description: 'must not create a second refund' } }, 500)
      })

      try {
        // The operator may retry with a different amount; Razorpay's recorded
        // refund for this attempt is the source of truth.
        const result = await issueOrderRefund({ orderNumber, amountInr: 500 })
        assert.equal(result.refundId, 'rfnd_recovered')
        assert.equal(result.refundedInr, 200)
        assert.equal(
          stub.calls.filter((c) => c.method === 'POST').length,
          0,
          'no new refund may be created while recovering',
        )
      } finally {
        stub.restore()
      }

      const payment = await PaymentModel.findOne({ razorpayOrderId: rzpOrderId }).lean()
      assert.equal(payment?.refundedAmount, 200)
      assert.deepEqual(payment?.refundIds, ['rfnd_recovered'])
      assert.equal(payment?.status, 'partially-refunded')
      assert.equal(payment?.refundInProgress, false)
      assert.equal(payment?.refundAttempt, undefined)

      const order = await OrderModel.findOne({ orderNumber }).lean()
      assert.equal(order?.paymentStatus, 'partially-refunded')
    } finally {
      await Promise.all([
        OrderModel.deleteOne({ orderNumber }),
        PaymentModel.deleteOne({ razorpayOrderId: rzpOrderId }),
        AdminAuditLogModel.deleteMany({ entityId: orderNumber }),
      ])
      process.env.RAZORPAY_KEY_ID = prevKeyId
      process.env.RAZORPAY_KEY_SECRET = prevSecret
    }
  },
)

test(
  'a full refund clears the lock, records once, and blocks a second refund',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now() + 4
    const orderNumber = `BBRFDF${suffix}`
    const rzpOrderId = `order_rfdf_${suffix}`
    const rzpPaymentId = `pay_rfdf_${suffix}`
    const prevKeyId = process.env.RAZORPAY_KEY_ID
    const prevSecret = process.env.RAZORPAY_KEY_SECRET
    process.env.RAZORPAY_KEY_ID = 'rzp_test_refund'
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_refund_secret'

    try {
      await OrderModel.create({
        orderNumber,
        items: [{ slug: 'refund-rose', name: 'Refund Rose', price: 500, quantity: 1 }],
        subtotal: 500,
        totalAmount: 500,
        customer: { name: 'Refund Buyer', uid: `uid_rfdf_${suffix}`, pincode: '400612' },
        paymentMethod: 'razorpay',
        paymentStatus: 'paid',
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        status: 'confirmed',
      })
      await PaymentModel.create({
        orderNumber,
        uid: `uid_rfdf_${suffix}`,
        provider: 'razorpay',
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        amount: 500,
        amountPaise: 50000,
        currency: 'INR',
        status: 'captured',
      })

      const stub = installFetch((call) => {
        assert.equal(call.method, 'POST')
        assert.ok(call.url.endsWith(`/payments/${rzpPaymentId}/refund`))
        const body = JSON.parse(call.body || '{}')
        assert.equal(body.amount, 50000)
        assert.ok(body.notes?.refundAttemptId)
        return jsonResponse({
          id: 'rfnd_full',
          entity: 'refund',
          amount: 50000,
          currency: 'INR',
          payment_id: rzpPaymentId,
          status: 'processed',
        })
      })

      try {
        const result = await issueOrderRefund({ orderNumber })
        assert.equal(result.refundId, 'rfnd_full')
        assert.equal(result.paymentStatus, 'refunded')
      } finally {
        stub.restore()
      }

      const payment = await PaymentModel.findOne({ razorpayOrderId: rzpOrderId }).lean()
      assert.equal(payment?.refundedAmount, 500)
      assert.equal(payment?.status, 'refunded')
      assert.equal(payment?.refundInProgress, false)

      const order = await OrderModel.findOne({ orderNumber }).lean()
      assert.equal(order?.paymentStatus, 'refunded')
      assert.equal(order?.status, 'refunded')

      await assert.rejects(
        () => issueOrderRefund({ orderNumber }),
        /not eligible for refund/,
      )
    } finally {
      await Promise.all([
        OrderModel.deleteOne({ orderNumber }),
        PaymentModel.deleteOne({ razorpayOrderId: rzpOrderId }),
        AdminAuditLogModel.deleteMany({ entityId: orderNumber }),
      ])
      process.env.RAZORPAY_KEY_ID = prevKeyId
      process.env.RAZORPAY_KEY_SECRET = prevSecret
    }
  },
)
