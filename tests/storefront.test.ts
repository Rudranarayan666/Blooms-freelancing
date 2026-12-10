import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  computeShippingFee,
  formatPrice,
  getDiscountInfo,
  isUnoptimizedImageSrc,
} from '../src/frontend/lib/format'
import { encodeAdminToken, verifyAdminToken } from '../src/backend/auth/admin-token'
import { matchesBudget, rankGiftMatches } from '../src/frontend/features/catalog/discovery-config'
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../src/backend/payment/razorpay'
import {
  normalizeWhatsAppDigits,
  productInquiryMessage,
  safeGoogleMapsEmbedUrl,
  site,
  whatsappLink,
} from '../src/shared/config/site'
import { getPolicy } from '../src/shared/config/policies'
import { ORDER_STATUSES, PAYMENT_STATUSES } from '../src/shared/types/order'
import type { Product } from '../src/shared/types/catalog'

const sampleProducts: Product[] = [
  {
    slug: 'budget-rose',
    name: 'Single Red Rose',
    price: 149,
    images: ['/logo/bloom-blossom-logo.png'],
    categories: ['single-rose', 'real'],
    description: 'Single fresh rose.',
    availability: 'in-stock',
    inStock: true,
    bestSeller: false,
  },
  {
    slug: 'combo-hamper',
    name: 'Chocolate & Teddy Combo',
    price: 1499,
    originalPrice: 1899,
    images: ['/logo/bloom-blossom-logo.png'],
    categories: ['chocolate', 'hamper', 'best-seller'],
    description: 'Chocolate bouquet with teddy.',
    availability: 'in-stock',
    inStock: true,
    bestSeller: true,
  },
  {
    slug: 'sold-out-hamper',
    name: 'Sold Out Hamper',
    price: 1099,
    images: ['/logo/bloom-blossom-logo.png'],
    categories: ['hamper', 'girls'],
    description: 'Unavailable item.',
    availability: 'in-stock',
    inStock: false,
    bestSeller: false,
  },
]

test('getDiscountInfo computes exact discount percentage and savings cleanly', () => {
  assert.deepEqual(getDiscountInfo(1499, 1899), {
    hasDiscount: true,
    percent: 21,
    savings: 400,
  })
  assert.deepEqual(getDiscountInfo(1299, 1299), {
    hasDiscount: false,
    percent: 0,
    savings: 0,
  })
  assert.deepEqual(getDiscountInfo(1500, 1200), {
    hasDiscount: false,
    percent: 0,
    savings: 0,
  })
  assert.deepEqual(getDiscountInfo(1299, undefined), {
    hasDiscount: false,
    percent: 0,
    savings: 0,
  })
  assert.equal(formatPrice(1499), '₹1,499')
})

test('computeShippingFee enforces configured fee and free delivery threshold', () => {
  assert.equal(computeShippingFee(500, 0, 999), 0)
  assert.equal(computeShippingFee(0, 79, 999), 0)
  assert.equal(computeShippingFee(500, 79, 999), 79)
  assert.equal(computeShippingFee(999, 79, 999), 0)
  assert.equal(computeShippingFee(1500, 79, 999), 0)
})

test('Gift Finder budget matching and ranking exclude out-of-stock products', () => {
  assert.equal(matchesBudget(149, 'under-899'), true)
  assert.equal(matchesBudget(1499, '900-1499'), true)
  assert.equal(matchesBudget(1499, '1500-plus'), false)

  const birthdayMatches = rankGiftMatches(sampleProducts, 'birthday', 'anyone', '900-1499')
  assert.equal(birthdayMatches.length, 1)
  assert.equal(birthdayMatches[0].slug, 'combo-hamper')
})

test('WhatsApp links normalize 10-digit overrides and fallback safely', () => {
  assert.equal(normalizeWhatsAppDigits('98765 43210'), '919876543210')
  assert.equal(normalizeWhatsAppDigits('+91 98765-43210'), '919876543210')
  assert.equal(normalizeWhatsAppDigits(undefined), '917208912982')
  assert.ok(whatsappLink('Hello', '9876543210').startsWith('https://wa.me/919876543210?text=Hello'))
})

test('Razorpay payment and webhook HMAC signatures verify strictly', () => {
  const prevKeyId = process.env.RAZORPAY_KEY_ID
  const prevSecret = process.env.RAZORPAY_KEY_SECRET
  const prevWebhook = process.env.RAZORPAY_WEBHOOK_SECRET
  const secret = 'test_secret_123'
  process.env.RAZORPAY_KEY_ID = 'rzp_test_123'
  process.env.RAZORPAY_KEY_SECRET = secret
  process.env.RAZORPAY_WEBHOOK_SECRET = secret

  try {
    const razorpayOrderId = 'order_ABC123'
    const razorpayPaymentId = 'pay_XYZ789'
    const validPaySig = createHmac('sha256', secret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex')

    assert.equal(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: validPaySig,
      }),
      true,
    )
    assert.equal(
      verifyRazorpayPaymentSignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature: 'tampered',
      }),
      false,
    )

    const webhookPayload = JSON.stringify({ event: 'payment.captured' })
    const validHookSig = createHmac('sha256', secret).update(webhookPayload).digest('hex')
    assert.equal(verifyRazorpayWebhookSignature(webhookPayload, validHookSig), true)
    assert.equal(verifyRazorpayWebhookSignature(webhookPayload, 'bad_sig'), false)
  } finally {
    process.env.RAZORPAY_KEY_ID = prevKeyId
    process.env.RAZORPAY_KEY_SECRET = prevSecret
    process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhook
  }
})

test('productInquiryMessage encodes custom bouquet name cleanly in WhatsApp URL', () => {
  const msg = productInquiryMessage('Nikah White Bouquet')
  assert.match(msg, /Nikah White Bouquet/)
  assert.ok(whatsappLink(msg, '7208912982').includes('Nikah%20White%20Bouquet'))
})

test('getDiscountInfo rounds cleanly and excludes zero-price anomalies', () => {
  assert.deepEqual(getDiscountInfo(0, 500), { hasDiscount: false, percent: 0, savings: 0 })
  assert.deepEqual(getDiscountInfo(499, 1000), { hasDiscount: true, percent: 50, savings: 501 })
})

test('admin token signing rejects tampered or missing tokens', () => {
  const token = encodeAdminToken()
  assert.equal(verifyAdminToken(token), true)
  assert.equal(verifyAdminToken(undefined), false)
  assert.equal(verifyAdminToken(`${token}tamper`), false)
  assert.equal(verifyAdminToken('invalid.token'), false)
})

test('isUnoptimizedImageSrc keeps external non-Cloudinary hosts off Next image proxy', () => {
  assert.equal(isUnoptimizedImageSrc('/logo/bloom-blossom-logo.png'), false)
  assert.equal(isUnoptimizedImageSrc('https://res.cloudinary.com/demo/image/upload/v1/sample.jpg'), false)
  assert.equal(isUnoptimizedImageSrc('https://example.com/photo.jpg'), true)
  assert.equal(isUnoptimizedImageSrc('data:image/png;base64,iVBORw0KGgo='), true)
})

test('required legal policies (privacy, terms, cookie) exist with sections', () => {
  for (const slug of ['privacy-policy', 'terms-and-conditions', 'cookie-policy']) {
    const doc = getPolicy(slug)
    assert.ok(doc, `Missing policy: ${slug}`)
    assert.ok(doc.sections.length >= 2)
  }
})

test('order and payment status enums enforce prepaid-only fulfillment', () => {
  assert.ok(ORDER_STATUSES.includes('confirmed'))
  assert.ok(ORDER_STATUSES.includes('out-for-delivery'))
  assert.ok(ORDER_STATUSES.includes('delivered'))
  assert.equal((ORDER_STATUSES as readonly string[]).includes('cod'), false)
  assert.deepEqual(PAYMENT_STATUSES, ['pending', 'paid', 'failed', 'refunded', 'partially-refunded'])
})

test('safeGoogleMapsEmbedUrl pins boutique coordinates and rejects untrusted hosts', () => {
  assert.ok(site.mapEmbedUrl.includes('loc:19.1672,73.0280'))
  assert.ok(site.mapEmbedUrl.includes('iwloc=A'))
  assert.equal(safeGoogleMapsEmbedUrl(undefined), site.mapEmbedUrl)
  assert.equal(
    safeGoogleMapsEmbedUrl('https://www.google.com/maps?q=Halima+Apt,+Near+Gazi+Tower,+Mumbra,+Thane&output=embed'),
    site.mapEmbedUrl,
  )
  assert.equal(safeGoogleMapsEmbedUrl('https://evil.example/maps'), site.mapEmbedUrl)
  const customEmbed = 'https://www.google.com/maps/embed?pb=!1m18!1d123'
  assert.equal(safeGoogleMapsEmbedUrl(customEmbed), customEmbed)
})
