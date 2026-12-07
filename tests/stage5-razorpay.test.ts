import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'crypto'
import { checkoutPayloadSchema } from '../src/backend/validation/schemas'
import {
  createRazorpayOrder,
  refundRazorpayPayment,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../src/backend/payment/razorpay'

test('checkout schema strictly forbids COD and accepts prepaid Razorpay/WhatsApp', () => {
  for (const badMethod of ['cod', 'COD', 'cash', 'cash-on-delivery']) {
    const res = checkoutPayloadSchema.safeParse({
      items: [{ slug: 'single-red-rose', qty: 1 }],
      customer: {
        name: 'Ayesha Khan',
        address: '104 Halima Apt Mumbra',
        city: 'Thane',
        pincode: '400612',
      },
      paymentMethod: badMethod,
    })
    assert.equal(res.success, false, `Method ${badMethod} must be rejected`)
  }

  const ok = checkoutPayloadSchema.safeParse({
    items: [{ slug: 'single-red-rose', qty: 2 }],
    customer: {
      name: 'Ayesha Khan',
      address: '104 Halima Apt Mumbra',
      city: 'Thane',
      pincode: '400612',
    },
    paymentMethod: 'razorpay',
    idempotencyKey: 'chk_1234567890',
  })
  assert.equal(ok.success, true)
})

test('Razorpay payment and webhook HMAC-SHA256 verification enforces exact signatures', () => {
  const prevKeyId = process.env.RAZORPAY_KEY_ID
  const prevSecret = process.env.RAZORPAY_KEY_SECRET
  const prevWebhook = process.env.RAZORPAY_WEBHOOK_SECRET

  process.env.RAZORPAY_KEY_ID = 'rzp_test_123456'
  process.env.RAZORPAY_KEY_SECRET = 'rzp_secret_abc'
  process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_xyz_999'

  try {
    const orderId = 'order_Test123'
    const paymentId = 'pay_Test456'
    const sig = createHmac('sha256', 'rzp_secret_abc')
      .update(`${orderId}|${paymentId}`)
      .digest('hex')

    assert.equal(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: sig,
      }),
      true,
    )
    assert.equal(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_Tampered',
        razorpaySignature: sig,
      }),
      false,
    )

    const rawBody = JSON.stringify({ event: 'payment.captured', id: 'evt_1' })
    const whSig = createHmac('sha256', 'whsec_xyz_999').update(rawBody).digest('hex')
    assert.equal(verifyRazorpayWebhookSignature(rawBody, whSig), true)
    assert.equal(verifyRazorpayWebhookSignature(`${rawBody} `, whSig), false)
    assert.equal(verifyRazorpayWebhookSignature(rawBody, null), false)
  } finally {
    process.env.RAZORPAY_KEY_ID = prevKeyId
    process.env.RAZORPAY_KEY_SECRET = prevSecret
    process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhook
  }
})

test('Razorpay sandbox HTTP client formats order and refund requests accurately', async () => {
  const prevKeyId = process.env.RAZORPAY_KEY_ID
  const prevSecret = process.env.RAZORPAY_KEY_SECRET
  const prevFetch = globalThis.fetch

  process.env.RAZORPAY_KEY_ID = 'rzp_test_key'
  process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret'

  const calls: Array<{ url: string; method?: string; auth?: string; body?: string }> = []
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers)
    calls.push({
      url: String(input),
      method: init?.method,
      auth: headers.get('Authorization') ?? undefined,
      body: typeof init?.body === 'string' ? init.body : undefined,
    })

    if (String(input).endsWith('/orders')) {
      return new Response(
        JSON.stringify({
          id: 'order_Mock001',
          entity: 'order',
          amount: 109900,
          amount_paid: 0,
          amount_due: 109900,
          currency: 'INR',
          receipt: 'BB1234',
          status: 'created',
          created_at: 1700000000,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }

    return new Response(
      JSON.stringify({
        id: 'rfnd_Mock001',
        entity: 'refund',
        amount: 109900,
        currency: 'INR',
        payment_id: 'pay_Mock001',
        status: 'processed',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }) as typeof fetch

  try {
    const order = await createRazorpayOrder({
      amountPaise: 109900,
      receipt: 'BB1234',
      notes: { orderNumber: 'BB1234' },
    })
    assert.equal(order.id, 'order_Mock001')
    assert.equal(calls[0]?.method, 'POST')
    assert.ok(calls[0]?.auth?.startsWith('Basic '))

    const refund = await refundRazorpayPayment({
      paymentId: 'pay_Mock001',
      amountPaise: 109900,
    })
    assert.equal(refund.id, 'rfnd_Mock001')
    assert.ok(calls[1]?.url.endsWith('/payments/pay_Mock001/refund'))
  } finally {
    globalThis.fetch = prevFetch
    process.env.RAZORPAY_KEY_ID = prevKeyId
    process.env.RAZORPAY_KEY_SECRET = prevSecret
  }
})
