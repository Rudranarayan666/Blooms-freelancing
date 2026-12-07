import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SITE_SETTINGS } from '../src/shared/types/commerce'
import {
  calculateShippingFee,
  detectShippingZone,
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
})

test('shipping fee thresholds calculate accurately by zone', () => {
  assert.equal(calculateShippingFee(500, 'local-mumbai-thane', DEFAULT_SITE_SETTINGS), 79)
  assert.equal(calculateShippingFee(999, 'local-mumbai-thane', DEFAULT_SITE_SETTINGS), 0)
  assert.equal(calculateShippingFee(1200, 'pan-india', DEFAULT_SITE_SETTINGS), 149)
  assert.equal(calculateShippingFee(1499, 'pan-india', DEFAULT_SITE_SETTINGS), 0)
})

test('hamper engine and catalog search work cleanly when DB is off (preview seed mode)', async () => {
  const prevUri = process.env.MONGODB_URI
  process.env.MONGODB_URI = ''

  try {
    const hamper = await validateAndPriceHamper({
      configSlug: 'signature-custom-hamper',
      baseSlug: 'mini-premium-girls-hamper',
      addons: [
        { slug: 'single-red-rose', qty: 2 },
        { slug: 'blue-rose-bouquet', qty: 1 },
      ],
      quantity: 1,
      personalisation: { giftNote: 'Happy Birthday!', recipientName: 'Ayesha', senderName: 'Rohan' },
      substitutionPreference: 'confirm-whatsapp',
    })
    assert.equal(hamper.basePrice, 1099)
    assert.equal(hamper.addonsSubtotal, 149 * 2 + 199)
    assert.equal(hamper.unitPrice, 1099 + 149 * 2 + 199)

    await assert.rejects(
      () =>
        validateAndPriceHamper({
          configSlug: 'signature-custom-hamper',
          baseSlug: 'mini-premium-girls-hamper',
          addons: [{ slug: 'mini-premium-girls-hamper', qty: 1 }],
        }),
      /duplicate the centerpiece/,
    )

    const quote = await priceCartItems({
      items: [
        { slug: 'mini-premium-girls-hamper', qty: 1, itemType: 'standard' },
        {
          slug: 'classic-red-rose-bouquet',
          qty: 1,
          itemType: 'custom-hamper',
          hamperConfigSlug: 'signature-custom-hamper',
          addonSlugs: [{ slug: 'single-red-rose', qty: 1 }],
        },
      ],
      pincode: '400612',
    })
    assert.equal(quote.subtotal, 1099 + (899 + 149))
    assert.equal(quote.shippingFee, 0)
    assert.equal(quote.totalAmount, quote.subtotal)
    assert.equal(quote.deliveryCompatible, true)

    const catalogRes = await queryCatalogPaginated({
      occasion: 'birthday',
      budget: '900-1499',
      sort: 'price-asc',
      page: 1,
      limit: 5,
    })
    assert.ok(catalogRes.products.length > 0)
    assert.ok(catalogRes.products.every((p) => p.price >= 900 && p.price <= 1499))
  } finally {
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri
  }
})
