import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'crypto'
import {
  assertSafeImageDimensions,
  extractImageDimensions,
  isAllowedReviewCloudinaryUrl,
} from '../src/backend/media/cloudinary'
import {
  encodeSignedToken,
  getRuntimeDevSecret,
  resolveSigningSecret,
  safeCompareStrings,
  verifySignedToken,
} from '../src/backend/security/hmac-token'
import { isAllowedOrigin } from '../src/backend/security/request-guards'
import { verifyIdToken } from '../src/backend/auth/firebase-admin'
import { escapeCsvCell } from '../src/frontend/lib/format'
import { safeExternalHttpsUrl } from '../src/shared/config/site'
import { customerAddressPatchSchema, reviewCreateSchema } from '../src/backend/validation/schemas'
import { GET as healthGet } from '../src/app/api/health/route'
import { GET as orderDetailGet } from '../src/app/api/orders/[orderNumber]/route'
import { POST as contactPost } from '../src/app/api/contact/route'
import { DELETE as newsletterDelete, POST as newsletterPost } from '../src/app/api/newsletter/route'

test('production secret resolution enforces presence and 16+ char minimum length', () => {
  const prevEnv = process.env.NODE_ENV
  const prevSecret = process.env.TEST_SEC_KEY
  ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'

  try {
    delete process.env.TEST_SEC_KEY
    assert.throws(
      () => resolveSigningSecret(['TEST_SEC_KEY'], getRuntimeDevSecret('t'), 'test'),
      /must be set in production/i,
    )

    process.env.TEST_SEC_KEY = 'short-weak'
    assert.throws(
      () => resolveSigningSecret(['TEST_SEC_KEY'], getRuntimeDevSecret('t'), 'test'),
      /at least 16 characters/i,
    )

    process.env.TEST_SEC_KEY = 'a'.repeat(32)
    assert.equal(
      resolveSigningSecret(['TEST_SEC_KEY'], getRuntimeDevSecret('t'), 'test'),
      'a'.repeat(32),
    )
  } finally {
    ;(process.env as Record<string, string | undefined>).NODE_ENV = prevEnv
    if (prevSecret === undefined) delete process.env.TEST_SEC_KEY
    else process.env.TEST_SEC_KEY = prevSecret
  }
})

test('verifySignedToken enforces mandatory jti and safeCompareStrings handles unequal lengths', () => {
  const secret = 'test-signing-key-at-least-32-chars!!'
  assert.equal(safeCompareStrings('abc', 'abc'), true)
  assert.equal(safeCompareStrings('abc', 'abcd'), false)
  assert.equal(safeCompareStrings('abc', 'abx'), false)

  // Legacy-shaped payload lacking jti must fail closed
  const noJtiPayload = Buffer.from(
    JSON.stringify({ uid: 'u1', iat: Date.now(), exp: Date.now() + 60_000 }),
  ).toString('base64url')
  const sig = createHmac('sha256', secret).update(`customer:${noJtiPayload}`).digest('hex')
  assert.equal(verifySignedToken(`${noJtiPayload}.${sig}`, 'customer', secret), null)

  const valid = encodeSignedToken('customer', { uid: 'u1' }, 60, secret)
  assert.equal(verifySignedToken<{ uid: string; exp: number }>(valid, 'customer', secret)?.uid, 'u1')
})

test('ALLOW_DEMO_AUTH cannot bypass Firebase verification outside NODE_ENV=development', async () => {
  const prevEnv = process.env.NODE_ENV
  const prevDemo = process.env.ALLOW_DEMO_AUTH
  const prevFb = process.env.FIREBASE_PROJECT_ID
  delete process.env.FIREBASE_PROJECT_ID
  process.env.ALLOW_DEMO_AUTH = 'true'

  try {
    ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
    assert.equal(await verifyIdToken('any-token-value-123456'), null)

    ;(process.env as Record<string, string | undefined>).NODE_ENV = 'test'
    assert.equal(await verifyIdToken('any-token-value-123456'), null)
  } finally {
    ;(process.env as Record<string, string | undefined>).NODE_ENV = prevEnv
    if (prevDemo === undefined) delete process.env.ALLOW_DEMO_AUTH
    else process.env.ALLOW_DEMO_AUTH = prevDemo
    if (prevFb !== undefined) process.env.FIREBASE_PROJECT_ID = prevFb
  }
})

test('isAllowedOrigin rejects sibling same-site metadata and untrusted x-forwarded-host spoofing', () => {
  const prevTrustHost = process.env.TRUST_X_FORWARDED_HOST
  delete process.env.TRUST_X_FORWARDED_HOST

  try {
    const siblingSite = new Request('https://bloomblossom.vercel.app/api/cart', {
      method: 'PUT',
      headers: {
        host: 'bloomblossom.vercel.app',
        origin: 'https://bloomblossom.vercel.app',
        'sec-fetch-site': 'same-site',
      },
    })
    assert.equal(isAllowedOrigin(siblingSite, { requireExplicitOrigin: true }), false)

    const spoofedFwdHost = new Request('https://bloomblossom.vercel.app/api/cart', {
      method: 'PUT',
      headers: {
        host: 'bloomblossom.vercel.app',
        'x-forwarded-host': 'evil.attacker',
        origin: 'https://evil.attacker',
      },
    })
    assert.equal(isAllowedOrigin(spoofedFwdHost, { requireExplicitOrigin: true }), false)
  } finally {
    if (prevTrustHost === undefined) delete process.env.TRUST_X_FORWARDED_HOST
    else process.env.TRUST_X_FORWARDED_HOST = prevTrustHost
  }
})

test('image dimension check blocks PNG decompression bombs', () => {
  // Valid PNG signature + IHDR chunk reporting 12000 x 12000 (> 8000px limit)
  const bombPng = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bombPng, 0)
  bombPng.writeUInt32BE(13, 8)
  bombPng.write('IHDR', 12, 'ascii')
  bombPng.writeUInt32BE(12000, 16)
  bombPng.writeUInt32BE(12000, 20)

  const dims = extractImageDimensions(bombPng, 'image/png')
  assert.deepEqual(dims, { width: 12000, height: 12000 })
  assert.throws(() => assertSafeImageDimensions(bombPng, 'image/png'), /dimensions exceed/i)
})

test('review image schema blocks product asset URLs and foreign Cloudinary accounts when configured', () => {
  const prevCloud = process.env.CLOUDINARY_CLOUD_NAME
  process.env.CLOUDINARY_CLOUD_NAME = 'studio-cloud'

  try {
    assert.equal(
      isAllowedReviewCloudinaryUrl(
        'https://res.cloudinary.com/studio-cloud/image/upload/v1/bloom-blossom/reviews/rev1.webp',
      ),
      true,
    )
    assert.equal(
      isAllowedReviewCloudinaryUrl(
        'https://res.cloudinary.com/studio-cloud/image/upload/v1/bloom-blossom/products/bouquet.webp',
      ),
      false,
    )
    assert.equal(
      isAllowedReviewCloudinaryUrl(
        'https://res.cloudinary.com/attacker-cloud/image/upload/v1/bloom-blossom/reviews/x.webp',
      ),
      false,
    )
    assert.equal(
      reviewCreateSchema.safeParse({
        productSlug: 'single-red-rose',
        rating: 5,
        comment: 'Fresh and clean wrapping',
        images: [
          'https://res.cloudinary.com/studio-cloud/image/upload/v1/bloom-blossom/products/bouquet.webp',
        ],
      }).success,
      false,
    )
  } finally {
    if (prevCloud === undefined) delete process.env.CLOUDINARY_CLOUD_NAME
    else process.env.CLOUDINARY_CLOUD_NAME = prevCloud
  }
})

test('escapeCsvCell, safeExternalHttpsUrl, and address PATCH schema enforce injection safety', () => {
  assert.equal(escapeCsvCell('  =HYPERLINK("http://evil")'), `"'  =HYPERLINK(""http://evil"")"`)
  assert.equal(escapeCsvCell('\r\n+1+1'), `"'\r\n+1+1"`)
  assert.equal(safeExternalHttpsUrl('javascript:alert(1)', 'https://bloomblossom.vercel.app'), 'https://bloomblossom.vercel.app')
  assert.equal(safeExternalHttpsUrl('https://instagram.com/bloom', 'https://fallback.test'), 'https://instagram.com/bloom')

  const partial = customerAddressPatchSchema.parse({ pincode: '400612' })
  assert.equal('label' in partial && partial.label !== undefined, false)
  assert.equal('isDefault' in partial && partial.isDefault !== undefined, false)
})

test('health endpoint hides internal config in production and fail-closes without DB', async () => {
  const prevEnv = process.env.NODE_ENV
  const prevUri = process.env.MONGODB_URI
  ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
  process.env.MONGODB_URI = ''

  try {
    const res = await healthGet()
    assert.equal(res.status, 503)
    const body = await res.json()
    assert.equal(body.ok, false)
    assert.equal('services' in body, false)
  } finally {
    ;(process.env as Record<string, string | undefined>).NODE_ENV = prevEnv
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri
  }
})

test('order route rejects unauthenticated calls and Turnstile enforces token when configured', async () => {
  const unauthOrder = await orderDetailGet(
    new Request('http://localhost/api/orders/BB-1234'),
    { params: Promise.resolve({ orderNumber: '%E0%A4%A' }) },
  )
  assert.equal(unauthOrder.status, 401)

  const prevTurnstile = process.env.TURNSTILE_SECRET_KEY
  process.env.TURNSTILE_SECRET_KEY = 'turnstile-test-secret'
  try {
    const blockedContact = await contactPost(
      new Request('https://bloomblossom.vercel.app/api/contact', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.vercel.app',
          origin: 'https://bloomblossom.vercel.app',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Test Customer',
          phone: '9876543210',
          message: 'Checking bot protection enforcement.',
        }),
      }),
    )
    assert.equal(blockedContact.status, 403)

    const blockedNewsletter = await newsletterPost(
      new Request('https://bloomblossom.vercel.app/api/newsletter', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.vercel.app',
          origin: 'https://bloomblossom.vercel.app',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contact: 'buyer@example.com',
          channel: 'email',
        }),
      }),
    )
    assert.equal(blockedNewsletter.status, 403)
  } finally {
    if (prevTurnstile === undefined) delete process.env.TURNSTILE_SECRET_KEY
    else process.env.TURNSTILE_SECRET_KEY = prevTurnstile
  }

  // Non-string DELETE /api/newsletter never triggers 500 TypeError
  const unauthDel = await newsletterDelete(
    new Request('https://bloomblossom.vercel.app/api/newsletter', {
      method: 'DELETE',
      headers: {
        host: 'bloomblossom.vercel.app',
        origin: 'https://bloomblossom.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ contact: 12345 }),
    }),
  )
  assert.equal(unauthDel.status, 401)
})
