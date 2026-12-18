import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SITE_SETTINGS } from '../src/shared/types/commerce'
import {
  calculateShippingFee,
  detectShippingZone,
  isLocalFreshProduct,
  validateDeliveryCompatibility,
} from '../src/backend/catalog/pricing-service'
import { validateAndPriceHamper } from '../src/backend/catalog/hamper-service'
import { priceCartItems } from '../src/backend/orders/cart-wishlist-service'
import { queryCatalogPaginated } from '../src/backend/catalog/catalog-service'

test('shipping zone detection and delivery compatibility enforce Mumbai/Thane fresh-flower rule', () => {
  assert.equal(detectShippingZone('400612', DEFAULT_SITE_SETTINGS), 'local-mumbai-thane')
  assert.equal(detectShippingZone('401107', DEFAULT_SITE_SETTINGS), 'local-mumbai-thane')
  assert.equal(detectShippingZone('421301', DEFAULT_SITE_SETTINGS), 'local-mumbai-thane')
  assert.equal(detectShippingZone('110001', DEFAULT_SITE_SETTINGS), 'pan-india')

  const freshProduct = {
    name: 'Classic Red Rose Bouquet',
    shippingType: 'local-fresh' as const,
    categories: ['real'],
  }
  const hamperProduct = {
    name: "Mini Premium Girl's Hamper",
    shippingType: 'pan-india' as const,
    categories: ['hamper'],
  }

  assert.equal(
    validateDeliveryCompatibility([freshProduct], 'local-mumbai-thane').compatible,
    true,
  )
  const panIndiaFresh = validateDeliveryCompatibility([freshProduct, hamperProduct], 'pan-india')
  assert.equal(panIndiaFresh.compatible, false)
  assert.deepEqual(panIndiaFresh.incompatibleNames, ['Classic Red Rose Bouquet'])

  assert.equal(
    validateDeliveryCompatibility([hamperProduct], 'pan-india').compatible,
    true,
  )

  // Explicit pan-india satin rose keepsake ships nationally even inside single-rose category
  assert.equal(
    isLocalFreshProduct({ shippingType: 'pan-india', categories: ['single-rose', 'artificial'] }),
    false,
  )
  // Without explicit shippingType, only 'real' triggers fresh-flower local restriction (single-rose keepsakes ship pan-India)
  assert.equal(isLocalFreshProduct({ categories: ['single-rose'] }), false)
  assert.equal(isLocalFreshProduct({ categories: ['real'] }), true)
})

test('shipping fee thresholds calculate accurately by zone', () => {
  assert.equal(calculateShippingFee(500, 'local-mumbai-thane', DEFAULT_SITE_SETTINGS), 79)
  assert.equal(calculateShippingFee(999, 'local-mumbai-thane', DEFAULT_SITE_SETTINGS), 0)
  assert.equal(calculateShippingFee(1200, 'pan-india', DEFAULT_SITE_SETTINGS), 149)
  assert.equal(calculateShippingFee(1499, 'pan-india', DEFAULT_SITE_SETTINGS), 0)
})

test('hamper engine and catalog search fail closed when DB is off and catalog is empty', async () => {
  const prevUri = process.env.MONGODB_URI
  process.env.MONGODB_URI = ''

  try {
    await assert.rejects(
      () =>
        validateAndPriceHamper({
          configSlug: 'signature-custom-hamper',
          baseSlug: 'nonexistent-base',
          addons: [{ slug: 'nonexistent-addon', qty: 1 }],
          quantity: 1,
        }),
      /not found/i,
    )

    await assert.rejects(
      () =>
        priceCartItems({
          items: [{ slug: 'nonexistent-sku', qty: 1, itemType: 'standard' }],
          pincode: '400612',
        }),
      /not found/i,
    )

    const catalogRes = await queryCatalogPaginated({
      occasion: 'birthday',
      budget: '900-1499',
      sort: 'price-asc',
      page: 1,
      limit: 5,
    })
    assert.equal(catalogRes.products.length, 0)
    assert.equal(catalogRes.pagination.total, 0)
  } finally {
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri
  }
})
