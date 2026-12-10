import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ensureRazorpayPaymentCaptured,
  type RazorpayPaymentResponse,
} from '../src/backend/payment/razorpay'
import { AppError } from '../src/backend/http/api-response'

const prevKeyId = process.env.RAZORPAY_KEY_ID
const prevSecret = process.env.RAZORPAY_KEY_SECRET

process.env.RAZORPAY_KEY_ID = 'rzp_test_capture'
process.env.RAZORPAY_KEY_SECRET = 'rzp_test_capture_secret'

function paymentResponse(overrides: Partial<RazorpayPaymentResponse> = {}): RazorpayPaymentResponse {
  return {
    id: 'pay_Capture001',
    entity: 'payment',
    amount: 109900,
    currency: 'INR',
    status: 'authorized',
    order_id: 'order_Capture001',
    method: 'upi',
    captured: false,
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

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

test('capture helper returns an already captured payment without any HTTP call', async () => {
  const stub = installFetch(() => jsonResponse({ error: { description: 'unexpected call' } }, 500))
  try {
    const payment = paymentResponse({ status: 'captured', captured: true })
    const settled = await ensureRazorpayPaymentCaptured(payment)
    assert.equal(settled.status, 'captured')
    assert.equal(stub.calls.length, 0)
  } finally {
    stub.restore()
  }
})

test('capture helper captures an authorized payment for the exact authorized amount', async () => {
  const stub = installFetch((call) => {
    assert.ok(call.url.endsWith('/payments/pay_Capture001/capture'))
    assert.equal(call.method, 'POST')
    const body = JSON.parse(call.body || '{}')
    assert.equal(body.amount, 109900)
    assert.equal(body.currency, 'INR')
    return jsonResponse(paymentResponse({ status: 'captured', captured: true }))
  })
  try {
    const settled = await ensureRazorpayPaymentCaptured(paymentResponse())
    assert.equal(settled.status, 'captured')
    assert.equal(stub.calls.length, 1)
  } finally {
    stub.restore()
  }
})

test('capture helper treats a rejected capture as success when a concurrent capture won', async () => {
  const stub = installFetch((call) => {
    if (call.url.endsWith('/capture')) {
      return jsonResponse({ error: { description: 'Payment has already been captured' } }, 400)
    }
    if (call.url.endsWith('/payments/pay_Capture001')) {
      return jsonResponse(paymentResponse({ status: 'captured', captured: true }))
    }
    return jsonResponse({ error: { description: 'unexpected path' } }, 404)
  })
  try {
    const settled = await ensureRazorpayPaymentCaptured(paymentResponse())
    assert.equal(settled.status, 'captured')
    assert.equal(stub.calls.length, 2)
  } finally {
    stub.restore()
  }
})

test('capture helper fails closed with AWAITING_CAPTURE when Razorpay keeps the payment authorized', async () => {
  const stub = installFetch((call) => {
    if (call.url.endsWith('/capture')) {
      return jsonResponse({ error: { description: 'capture unavailable' } }, 502)
    }
    return jsonResponse(paymentResponse({ status: 'authorized' }))
  })
  try {
    await assert.rejects(
      () => ensureRazorpayPaymentCaptured(paymentResponse()),
      (error: unknown) =>
        error instanceof AppError &&
        error.code === 'PAYMENT_AWAITING_CAPTURE' &&
        error.status === 409,
    )
    assert.equal(stub.calls.length, 2)
  } finally {
    stub.restore()
  }
})

test('capture helper refuses failed payments without contacting Razorpay', async () => {
  const stub = installFetch(() => jsonResponse({ error: { description: 'unexpected call' } }, 500))
  try {
    await assert.rejects(
      () => ensureRazorpayPaymentCaptured(paymentResponse({ status: 'failed' })),
      (error: unknown) => error instanceof AppError && error.code === 'PAYMENT_NOT_CAPTURED',
    )
    assert.equal(stub.calls.length, 0)
  } finally {
    stub.restore()
  }
})

test('capture helper does not confirm when the capture response is not captured', async () => {
  const stub = installFetch((call) => {
    if (call.url.endsWith('/capture')) {
      return jsonResponse(paymentResponse({ status: 'authorized' }))
    }
    return jsonResponse(paymentResponse({ status: 'authorized' }))
  })
  try {
    await assert.rejects(
      () => ensureRazorpayPaymentCaptured(paymentResponse()),
      (error: unknown) => error instanceof AppError && error.code === 'PAYMENT_AWAITING_CAPTURE',
    )
    assert.equal(stub.calls.length, 2)
  } finally {
    stub.restore()
  }
})

test.after(() => {
  process.env.RAZORPAY_KEY_ID = prevKeyId
  process.env.RAZORPAY_KEY_SECRET = prevSecret
})
