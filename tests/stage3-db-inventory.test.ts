import test from 'node:test'
import assert from 'node:assert/strict'
import { canTransitionOrderStatus, ORDER_STATUSES } from '../src/shared/types/order'
import { toOrder } from '../src/backend/orders/order-service'
import { toProduct } from '../src/backend/catalog/catalog-service'
import { extractOrderStockItems } from '../src/backend/catalog/inventory-service'

test('order status transition matrix blocks invalid backward/terminal transitions', () => {
  assert.equal(canTransitionOrderStatus('pending', 'confirmed'), true)
  assert.equal(canTransitionOrderStatus('confirmed', 'preparing'), true)
  assert.equal(canTransitionOrderStatus('preparing', 'ready-for-dispatch'), true)
  assert.equal(canTransitionOrderStatus('ready-for-dispatch', 'out-for-delivery'), true)
  assert.equal(canTransitionOrderStatus('out-for-delivery', 'delivered'), true)
  assert.equal(canTransitionOrderStatus('delivered', 'refunded'), true)

  // Disallowed backward transitions
  assert.equal(canTransitionOrderStatus('delivered', 'pending'), false)
  assert.equal(canTransitionOrderStatus('delivered', 'cancelled'), false)
  assert.equal(canTransitionOrderStatus('cancelled', 'delivered'), false)
  assert.equal(canTransitionOrderStatus('refunded', 'confirmed'), false)

  // Idempotent self-transition always allowed
  for (const s of ORDER_STATUSES) {
    assert.equal(canTransitionOrderStatus(s, s), true)
  }
})

test('toOrder computes totalAmount fallback cleanly for legacy order documents', () => {
  const legacy = toOrder({
    orderNumber: 'BB123456',
    subtotal: 1499,
    items: [{ slug: 'single-red-rose', name: 'Single Red Rose', price: 149, quantity: 1 }],
    createdAt: '2026-01-01T00:00:00.000Z',
  })
  assert.equal(legacy.totalAmount, 1499)
  assert.equal(legacy.discountAmount, 0)
  assert.equal(legacy.shippingFee, 0)
  assert.equal(legacy.paymentStatus, 'pending')
  assert.equal(legacy.shipmentStatus, 'not-created')
  assert.equal(legacy.dispatchApproved, false)
})

test('toProduct normalizes defaults for inventory and shipping fields', () => {
  const p = toProduct({
    slug: 'test-bouquet',
    name: 'Test Bouquet',
    price: 999,
  })
  assert.equal(p.trackInventory, false)
  assert.equal(p.lowStockThreshold, 3)
  assert.equal(p.shippingType, 'pan-india')
  assert.equal(p.weightGrams, 500)
  assert.equal(p.inStock, true)
  assert.equal(p.isHamperAddon, true)
})

test('extractOrderStockItems aggregates standard SKUs and custom hamper add-ons cleanly', () => {
  const stock = extractOrderStockItems([
    { slug: 'ferrero-pack', quantity: 1 },
    {
      slug: 'pink-bouquet',
      quantity: 2,
      hamperDetails: {
        addons: [
          { slug: 'ferrero-pack', quantity: 2 },
          { slug: 'single-rose', quantity: 1 },
        ],
      },
    },
  ])
  const map = new Map(stock.map((s) => [s.slug, s.quantity]))
  assert.equal(map.get('pink-bouquet'), 2)
  assert.equal(map.get('ferrero-pack'), 5)
  assert.equal(map.get('single-rose'), 2)
})
