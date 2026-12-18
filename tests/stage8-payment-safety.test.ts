import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ensureRazorpayPaymentCaptured,
  type RazorpayPaymentResponse,
} from '../src/backend/payment/razorpay'
import { AppError } from '../src/backend/http/api-response'
import { calculateShippingFee, isLocalFreshProduct } from '../src/backend/catalog/pricing-service'
import { mapShiprocketStatus } from '../src/backend/shipping/shipment-service'
import { resolveAllowedCorsOrigin } from '../src/backend/security/cors'
import { orderFulfillmentSchema, refundRequestSchema } from '../src/backend/validation/schemas'
import { DEFAULT_SITE_SETTINGS } from '../src/shared/types/commerce'
import cloudinaryLoader from '../src/frontend/lib/cloudinary-loader'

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

test('audit regressions: shipping threshold 0, fresh heuristic, Shiprocket statuses, Cloudinary chained transforms, CORS X-Forwarded-Host, and refund/fulfillment schemas', () => {
  // 1. Threshold 0 means "no free shipping limit" — must still charge shipping fee; ₹0 subtotal stays ₹0
  const noFreeLimit = {
    ...DEFAULT_SITE_SETTINGS,
    localShippingFee: 60,
    freeShippingThresholdLocal: 0,
    panIndiaShippingFee: 120,
    freeShippingThresholdPanIndia: 0,
  }
  assert.equal(calculateShippingFee(500, 'local-mumbai-thane', noFreeLimit), 60)
  assert.equal(calculateShippingFee(500, 'pan-india', noFreeLimit), 120)
  assert.equal(calculateShippingFee(0, 'local-mumbai-thane', noFreeLimit), 0)

  // 2. single-rose without shippingType must NOT be forced to local-fresh; real MUST be
  assert.equal(isLocalFreshProduct({ categories: ['single-rose'] } as Parameters<typeof isLocalFreshProduct>[0]), false)
  assert.equal(isLocalFreshProduct({ categories: ['real'] } as Parameters<typeof isLocalFreshProduct>[0]), true)

  // 3. Hyphenated & numeric Shiprocket status strings normalize properly
  assert.equal(mapShiprocketStatus('out-for-delivery').shipmentStatus, 'out-for-delivery')
  assert.equal(mapShiprocketStatus('in-transit').shipmentStatus, 'in-transit')
  assert.equal(mapShiprocketStatus('7').shipmentStatus, 'delivered')
  assert.equal(mapShiprocketStatus('42').shipmentStatus, 'picked-up')
  assert.equal(mapShiprocketStatus('17').shipmentStatus, 'out-for-delivery')

  // 4. Cloudinary loader strips ALL chained transform segments without duplicating
  const transformed = cloudinaryLoader({
    src: 'https://res.cloudinary.com/demo/image/upload/w_800,c_limit/q_auto,f_auto/v123/bouquet.jpg',
    width: 400,
    quality: 80,
  })
  assert.equal(
    transformed,
    'https://res.cloudinary.com/demo/image/upload/f_auto,c_limit,w_400,q_80/v123/bouquet.jpg',
  )

  // 5. CORS ignores spoofed X-Forwarded-Host when PROXY_SHARED_SECRET is set and header is missing
  const prevProxySecret = process.env.PROXY_SHARED_SECRET
  const prevNodeEnv = process.env.NODE_ENV
  try {
    process.env.PROXY_SHARED_SECRET = 'super-secret-proxy-token-123456'
    ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
    const spoofed = new Request('https://api.example/api/health', {
      headers: {
        origin: 'https://evil.example',
        'x-forwarded-host': 'evil.example',
        host: 'api.example',
      },
    })
    assert.equal(resolveAllowedCorsOrigin(spoofed), null)
  } finally {
    if (prevProxySecret === undefined) delete process.env.PROXY_SHARED_SECRET
    else process.env.PROXY_SHARED_SECRET = prevProxySecret
    ;(process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv
  }

  // 6. Fulfillment accepts partially-refunded & preserves omitted tracking fields as undefined; refunds reject fractional INR
  const ful = orderFulfillmentSchema.parse({ paymentStatus: 'partially-refunded' })
  assert.equal(ful.paymentStatus, 'partially-refunded')
  assert.equal(ful.courierName, undefined)
  assert.equal(ful.awbCode, undefined)
  assert.equal(ful.trackingUrl, undefined)
  assert.equal(refundRequestSchema.safeParse({ amountInr: 100.5 }).success, false)
  assert.equal(refundRequestSchema.safeParse({ amountInr: 100 }).success, true)
})

test.after(() => {
  process.env.RAZORPAY_KEY_ID = prevKeyId
  process.env.RAZORPAY_KEY_SECRET = prevSecret
})
