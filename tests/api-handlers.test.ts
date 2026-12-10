import test from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { GET as healthGet } from '../src/app/api/health/route'
import { GET as catalogGet } from '../src/app/api/catalog/route'
import { GET as catalogSlugGet } from '../src/app/api/catalog/[slug]/route'
import { GET as hampersGet } from '../src/app/api/hampers/route'
import { POST as hamperCalcPost } from '../src/app/api/hampers/calculate/route'
import { POST as quotePost } from '../src/app/api/cart/quote/route'
import { GET as serviceabilityGet } from '../src/app/api/shipping/serviceability/route'
import { POST as checkoutPost } from '../src/app/api/checkout/route'
import { POST as uploadPost } from '../src/app/api/upload/route'
import { POST as razorpayWebhookPost } from '../src/app/api/webhooks/razorpay/route'
import { POST as shiprocketWebhookPost } from '../src/app/api/webhooks/shiprocket/route'
import { POST as contactPost } from '../src/app/api/contact/route'
import { POST as reconcilePost } from '../src/app/api/internal/reconcile-payments/route'
import { DELETE as newsletterDelete } from '../src/app/api/newsletter/route'
import { GET as reviewsGet } from '../src/app/api/reviews/route'

test('public API route handlers work cleanly in offline seed preview mode', async () => {
  const prevUri = process.env.MONGODB_URI
  process.env.MONGODB_URI = ''

  try {
    const healthRes = await healthGet()
    assert.equal(healthRes.status, 200)
    const healthJson = await healthRes.json()
    assert.equal(healthJson.ok, true)
    assert.equal(healthJson.services.database, 'disabled')

    const catRes = await catalogGet(
      new Request('http://localhost/api/catalog?occasion=birthday&budget=900-1499&limit=5'),
    )
    assert.equal(catRes.status, 200)
    const catJson = await catRes.json()
    assert.equal(catJson.ok, true)
    assert.ok(catJson.products.length > 0)

    const slugRes = await catalogSlugGet(
      new Request('http://localhost/api/catalog/mini-premium-girls-hamper'),
      { params: Promise.resolve({ slug: 'mini-premium-girls-hamper' }) },
    )
    assert.equal(slugRes.status, 200)

    const missingSlugRes = await catalogSlugGet(
      new Request('http://localhost/api/catalog/does-not-exist'),
      { params: Promise.resolve({ slug: 'does-not-exist' }) },
    )
    assert.equal(missingSlugRes.status, 404)

    const hampersRes = await hampersGet(new Request('http://localhost/api/hampers'))
    assert.equal(hampersRes.status, 200)

    const calcRes = await hamperCalcPost(
      new Request('http://localhost/api/hampers/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          configSlug: 'signature-custom-hamper',
          baseSlug: 'mini-premium-girls-hamper',
          addons: [{ slug: 'single-red-rose', qty: 1 }],
        }),
      }),
    )
    assert.equal(calcRes.status, 200)
    const calcJson = await calcRes.json()
    assert.equal(calcJson.quote.unitPrice, 1099 + 149)

    const servRes = await serviceabilityGet(
      new Request('http://localhost/api/shipping/serviceability?pincode=110001'),
    )
    assert.equal(servRes.status, 200)
    const servJson = await servRes.json()
    assert.equal(servJson.serviceability.freshFlowersAvailable, false)
    assert.equal(servJson.serviceability.panIndiaAvailable, true)

    const quoteRes = await quotePost(
      new Request('http://localhost/api/cart/quote', {
        method: 'POST',
        headers: {
          host: 'localhost',
          origin: 'http://localhost',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          items: [{ slug: 'single-red-rose', qty: 1 }],
          pincode: '400612',
        }),
      }),
    )
    assert.equal(quoteRes.status, 200)
    const quoteJson = await quoteRes.json()
    assert.equal(quoteJson.ok, true)
    assert.equal(quoteJson.shippingZone, 'local-mumbai-thane')
    assert.equal(quoteJson.deliveryCompatible, true)
    assert.equal(typeof quoteJson.shippingFee, 'number')
    assert.equal(quoteJson.quote.shippingZone, 'local-mumbai-thane')

    const nonLocalQuoteRes = await quotePost(
      new Request('http://localhost/api/cart/quote', {
        method: 'POST',
        headers: {
          host: 'localhost',
          origin: 'http://localhost',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          items: [{ slug: 'single-red-rose', qty: 1 }],
          pincode: '110001',
        }),
      }),
    )
    assert.equal(nonLocalQuoteRes.status, 200)
    const nonLocalQuoteJson = await nonLocalQuoteRes.json()
    assert.equal(nonLocalQuoteJson.shippingZone, 'pan-india')
    assert.equal(nonLocalQuoteJson.deliveryCompatible, false)
    assert.ok(nonLocalQuoteJson.incompatibleProducts.length > 0)

    const hamperQuoteRes = await quotePost(
      new Request('http://localhost/api/cart/quote', {
        method: 'POST',
        headers: {
          host: 'localhost',
          origin: 'http://localhost',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          items: [
            {
              slug: 'mini-premium-girls-hamper',
              qty: 1,
              itemType: 'custom-hamper',
              hamperConfigSlug: 'signature-custom-hamper',
              addonSlugs: [{ slug: 'single-red-rose', qty: 2 }],
            },
          ],
          pincode: '400612',
        }),
      }),
    )
    assert.equal(hamperQuoteRes.status, 200)
    const hamperQuoteJson = await hamperQuoteRes.json()
    assert.equal(hamperQuoteJson.subtotal, 1099 + 149 * 2)
    assert.equal(hamperQuoteJson.items[0].itemType, 'custom-hamper')
    assert.equal(hamperQuoteJson.items[0].hamperDetails.addons[0].quantity, 2)

    const contactRes = await contactPost(
      new Request('http://localhost/api/contact', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'localhost',
          origin: 'http://localhost',
        },
        body: JSON.stringify({
          name: 'Rohan',
          phone: '9876543210',
          message: 'Looking for an anniversary hamper.',
        }),
      }),
    )
    assert.equal(contactRes.status, 201)
    const contactJson = await contactRes.json()
    assert.ok(contactJson.whatsappUrl.startsWith('https://wa.me/'))
  } finally {
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri
  }
})

test('mutation and webhook handlers enforce origin and signature security', async () => {
  const crossCheckout = await checkoutPost(
    new Request('https://bloomblossom.vercel.app/api/checkout', {
      method: 'POST',
      headers: {
        host: 'bloomblossom.vercel.app',
        origin: 'https://attacker.example',
      },
      body: '{}',
    }),
  )
  assert.equal(crossCheckout.status, 403)

  const crossUpload = await uploadPost(
    new Request('https://bloomblossom.vercel.app/api/upload', {
      method: 'POST',
      headers: {
        host: 'bloomblossom.vercel.app',
        origin: 'https://attacker.example',
      },
      body: '{}',
    }),
  )
  assert.equal(crossUpload.status, 403)

  const prevUri = process.env.MONGODB_URI
  process.env.MONGODB_URI = 'mongodb://localhost:27017/dummy'
  process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test'
  process.env.SHIPROCKET_WEBHOOK_TOKEN = 'sr_test'

  try {
    const rzpBad = await razorpayWebhookPost(
      new Request('http://localhost/api/webhooks/razorpay', {
        method: 'POST',
        headers: { 'x-razorpay-signature': 'invalid' },
        body: JSON.stringify({ event: 'payment.captured' }),
      }),
    )
    assert.equal(rzpBad.status, 401)

    const srBad = await shiprocketWebhookPost(
      new Request('http://localhost/api/webhooks/shiprocket', {
        method: 'POST',
        headers: { 'x-api-key': 'wrong' },
        body: JSON.stringify({ awb: 'AWB1' }),
      }),
    )
    assert.equal(srBad.status, 401)
  } finally {
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri
  }
})

test('internal reconcile-payments endpoint enforces CRON_SECRET and skips safely when DB disabled', async () => {
  const prevCron = process.env.CRON_SECRET
  const prevUri = process.env.MONGODB_URI
  delete process.env.CRON_SECRET
  process.env.MONGODB_URI = ''

  try {
    const unconfigured = await reconcilePost(
      new Request('http://localhost/api/internal/reconcile-payments', { method: 'POST' }),
    )
    assert.equal(unconfigured.status, 503)

    process.env.CRON_SECRET = 'cron-secret-test-value-12345'

    const badAuth = await reconcilePost(
      new Request('http://localhost/api/internal/reconcile-payments', {
        method: 'POST',
        headers: { authorization: 'Bearer wrong-token' },
      }),
    )
    assert.equal(badAuth.status, 401)

    const validOffline = await reconcilePost(
      new Request('http://localhost/api/internal/reconcile-payments', {
        method: 'POST',
        headers: { authorization: 'Bearer cron-secret-test-value-12345' },
      }),
    )
    assert.equal(validOffline.status, 200)
    const body = await validOffline.json()
    assert.equal(body.ok, true)
    assert.equal(body.dbEnabled, false)
    assert.equal(body.scanned, 0)
  } finally {
    if (prevCron !== undefined) process.env.CRON_SECRET = prevCron
    else delete process.env.CRON_SECRET
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri
  }
})

test('bot/scanner protections reject originless spam, validate slugs, and require auth on unsubscribe', async () => {
  const headerlessContact = await contactPost(
    new Request('https://bloomblossom.in/api/contact', {
      method: 'POST',
      headers: { host: 'bloomblossom.in', 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Bot', phone: '9876543210', message: 'spam link' }),
    }),
  )
  assert.equal(headerlessContact.status, 403)

  const honeypotContact = await contactPost(
    new Request('https://bloomblossom.in/api/contact', {
      method: 'POST',
      headers: {
        host: 'bloomblossom.in',
        origin: 'https://bloomblossom.in',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'Bot',
        phone: '9876543210',
        message: 'spam payload',
        website: 'https://spam-bot.example',
      }),
    }),
  )
  assert.equal(honeypotContact.status, 201)
  const hpBody = await honeypotContact.json()
  assert.equal(hpBody.whatsappUrl, '')

  const unauthUnsub = await newsletterDelete(
    new Request('https://bloomblossom.in/api/newsletter', {
      method: 'DELETE',
      headers: {
        host: 'bloomblossom.in',
        origin: 'https://bloomblossom.in',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ contact: 'victim@example.com' }),
    }),
  )
  assert.equal(unauthUnsub.status, 401)

  const badSlugRes = await catalogSlugGet(new Request('http://localhost/api/catalog/bad..slug'), {
    params: Promise.resolve({ slug: '../etc/passwd' }),
  })
  assert.equal(badSlugRes.status, 400)

  const badReviewSlugRes = await reviewsGet(
    new Request('http://localhost/api/reviews?productSlug=$ne'),
  )
  assert.equal(badReviewSlugRes.status, 400)

  const prevUri = process.env.MONGODB_URI
  process.env.MONGODB_URI = ''
  try {
    const oversizedUpload = await uploadPost(
      new Request('https://bloomblossom.in/api/upload', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          origin: 'https://bloomblossom.in',
          'content-type': 'multipart/form-data; boundary=----test',
          'content-length': String(12 * 1024 * 1024),
        },
        body: '',
      }),
    )
    assert.equal(oversizedUpload.status, 413)

    const unauthUpload = await uploadPost(
      new Request('https://bloomblossom.in/api/upload', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          origin: 'https://bloomblossom.in',
          'content-type': 'multipart/form-data; boundary=----test',
        },
        body: '',
      }),
    )
    assert.equal(unauthUpload.status, 401)
  } finally {
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri
  }
})

// Some handlers open the shared Mongoose connection when a database URI is set.
// Close it so the test process can exit.
test.after(async () => {
  if (!process.env.MONGODB_URI) return
  await mongoose.disconnect()
})
