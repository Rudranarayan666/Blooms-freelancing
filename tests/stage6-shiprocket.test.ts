import test from 'node:test'
import assert from 'node:assert/strict'
import {
  authenticateShiprocket,
  clearShiprocketTokenCache,
  createShiprocketAdhocOrder,
  verifyShiprocketWebhookToken,
} from '../src/backend/shipping/shiprocket'
import { mapShiprocketStatus } from '../src/backend/shipping/shipment-service'

test('mapShiprocketStatus maps Shiprocket tracking states accurately', () => {
  assert.deepEqual(mapShiprocketStatus('PICKED UP'), {
    shipmentStatus: 'picked-up',
    orderStatus: 'out-for-delivery',
  })
  assert.deepEqual(mapShiprocketStatus('OUT FOR DELIVERY'), {
    shipmentStatus: 'out-for-delivery',
    orderStatus: 'out-for-delivery',
  })
  assert.deepEqual(mapShiprocketStatus('DELIVERED'), {
    shipmentStatus: 'delivered',
    orderStatus: 'delivered',
  })
  assert.deepEqual(mapShiprocketStatus('RTO DELIVERED'), {
    shipmentStatus: 'rto',
  })
  assert.deepEqual(mapShiprocketStatus('CANCELLED'), {
    shipmentStatus: 'cancelled',
  })
})

test('verifyShiprocketWebhookToken validates exact secret token', () => {
  const prev = process.env.SHIPROCKET_WEBHOOK_TOKEN
  process.env.SHIPROCKET_WEBHOOK_TOKEN = 'sr_hook_secret_123'
  try {
    assert.equal(verifyShiprocketWebhookToken('sr_hook_secret_123'), true)
    assert.equal(verifyShiprocketWebhookToken('wrong_token'), false)
    assert.equal(verifyShiprocketWebhookToken(null), false)
  } finally {
    process.env.SHIPROCKET_WEBHOOK_TOKEN = prev
  }
})

test('Shiprocket client caches token and retries once on 401 expiry', async () => {
  const prevEmail = process.env.SHIPROCKET_EMAIL
  const prevPass = process.env.SHIPROCKET_PASSWORD
  const prevFetch = globalThis.fetch

  process.env.SHIPROCKET_EMAIL = 'ops@bloomblossom.in'
  process.env.SHIPROCKET_PASSWORD = 'secret'
  clearShiprocketTokenCache()

  let authCalls = 0
  let orderCalls = 0

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/auth/login')) {
      authCalls += 1
      return new Response(JSON.stringify({ token: `jwt_${authCalls}` }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (url.endsWith('/orders/create/adhoc')) {
      orderCalls += 1
      if (orderCalls === 1) {
        return new Response(JSON.stringify({ message: 'Token expired' }), { status: 401 })
      }
      return new Response(
        JSON.stringify({ order_id: 9911, shipment_id: 8822, status: 'NEW' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    return new Response(JSON.stringify({}), { status: 404 })
  }) as typeof fetch

  try {
    const t1 = await authenticateShiprocket()
    const t2 = await authenticateShiprocket()
    assert.equal(t1, 'jwt_1')
    assert.equal(t2, 'jwt_1')
    assert.equal(authCalls, 1)

    const res = await createShiprocketAdhocOrder({
      order_id: 'BB999',
      order_date: '2026-12-06 18:00',
      pickup_location: 'Primary',
      billing_customer_name: 'Test',
      billing_address: 'Halima Apt Thane',
      billing_city: 'Thane',
      billing_pincode: '400612',
      billing_state: 'Maharashtra',
      billing_country: 'India',
      billing_email: 'test@example.com',
      billing_phone: '9999999999',
      shipping_is_billing: true,
      order_items: [{ name: 'Hamper', sku: 'h1', units: 1, selling_price: 1099 }],
      payment_method: 'Prepaid',
      sub_total: 1099,
      length: 20,
      breadth: 20,
      height: 15,
      weight: 0.5,
    })

    assert.equal(res.order_id, 9911)
    assert.equal(res.shipment_id, 8822)
    assert.equal(authCalls, 2)
    assert.equal(orderCalls, 2)
  } finally {
    clearShiprocketTokenCache()
    globalThis.fetch = prevFetch
    process.env.SHIPROCKET_EMAIL = prevEmail
    process.env.SHIPROCKET_PASSWORD = prevPass
  }
})
