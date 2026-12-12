import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeAdminToken, verifyAdminToken } from '../src/backend/auth/admin-token'
import { encodeSignedToken, verifySignedToken } from '../src/backend/security/hmac-token'
import { getClientIp, rateLimit } from '../src/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '../src/backend/security/request-guards'
import { extractCloudinaryPublicId } from '../src/backend/media/cloudinary'
import { escapeCsvCell } from '../src/frontend/lib/format'

test('admin token signs, verifies, and rejects tampering', () => {
  const token = encodeAdminToken()
  assert.equal(verifyAdminToken(token), true)
  const [payload, sig] = token.split('.')
  const flipped = `${payload}.${sig.slice(0, -1)}${sig.endsWith('0') ? '1' : '0'}`
  assert.equal(verifyAdminToken(flipped), false)
  assert.equal(verifyAdminToken(undefined), false)
  assert.equal(verifyAdminToken('malformed'), false)
})

test('signed token rejects expired tokens and wrong prefix', () => {
  const secret = 'test-secret-123'
  const expired = encodeSignedToken('customer', { uid: 'u1' }, -10, secret)
  assert.equal(verifySignedToken(expired, 'customer', secret), null)

  const valid = encodeSignedToken('customer', { uid: 'u1' }, 60, secret)
  assert.deepEqual(
    verifySignedToken<{ uid: string; exp: number }>(valid, 'customer', secret)?.uid,
    'u1',
  )
  assert.equal(verifySignedToken(valid, 'admin', secret), null)
})

test('getClientIp ignores untrusted proxy headers and extracts valid trusted proxy IPs', () => {
  const prevVercel = process.env.VERCEL
  const prevVercelEnv = process.env.VERCEL_ENV
  const prevTrustReal = process.env.TRUST_X_REAL_IP
  const prevCf = process.env.CLOUDFLARE_PROXY_ENABLED
  delete process.env.VERCEL
  delete process.env.VERCEL_ENV
  delete process.env.TRUST_X_REAL_IP
  delete process.env.CLOUDFLARE_PROXY_ENABLED

  try {
    // Untrusted proxy headers must not override rightmost X-Forwarded-For or fallback
    const spoofAttempt = new Headers({
      'cf-connecting-ip': '1.2.3.4',
      'x-vercel-forwarded-for': '203.0.113.5',
      'x-real-ip': '198.51.100.9',
      'x-forwarded-for': 'not-an-ip!!;drop',
    })
    assert.equal(getClientIp(spoofAttempt), '127.0.0.1')

    process.env.VERCEL = '1'
    const hVercel = new Headers({ 'x-vercel-forwarded-for': '203.0.113.5, 10.0.0.1' })
    assert.equal(getClientIp(hVercel), '203.0.113.5')
    delete process.env.VERCEL

    process.env.TRUST_X_REAL_IP = 'true'
    const hReal = new Headers({ 'x-forwarded-for': 'not-an-ip!!;drop', 'x-real-ip': '198.51.100.9' })
    assert.equal(getClientIp(hReal), '198.51.100.9')

    assert.equal(getClientIp(new Headers()), '127.0.0.1')
  } finally {
    if (prevVercel !== undefined) process.env.VERCEL = prevVercel
    else delete process.env.VERCEL
    if (prevVercelEnv !== undefined) process.env.VERCEL_ENV = prevVercelEnv
    else delete process.env.VERCEL_ENV
    if (prevTrustReal !== undefined) process.env.TRUST_X_REAL_IP = prevTrustReal
    else delete process.env.TRUST_X_REAL_IP
    if (prevCf !== undefined) process.env.CLOUDFLARE_PROXY_ENABLED = prevCf
    else delete process.env.CLOUDFLARE_PROXY_ENABLED
  }
})

test('in-memory rateLimit enforces quota', () => {
  const key = `test-rl-${Date.now()}-${Math.random()}`
  assert.equal(rateLimit(key, 2, 10_000), true)
  assert.equal(rateLimit(key, 2, 10_000), true)
  assert.equal(rateLimit(key, 2, 10_000), false)
})

test('isAllowedOrigin enforces same-origin and blocks cross-site metadata', () => {
  const sameOrigin = new Request('https://bloomblossom.vercel.app/api/checkout', {
    method: 'POST',
    headers: {
      host: 'bloomblossom.vercel.app',
      origin: 'https://bloomblossom.vercel.app',
      'sec-fetch-site': 'same-origin',
    },
  })
  assert.equal(isAllowedOrigin(sameOrigin), true)

  const crossOrigin = new Request('https://bloomblossom.vercel.app/api/checkout', {
    method: 'POST',
    headers: {
      host: 'bloomblossom.vercel.app',
      origin: 'https://evil.example',
    },
  })
  assert.equal(isAllowedOrigin(crossOrigin), false)

  const nullOrigin = new Request('https://bloomblossom.vercel.app/api/checkout', {
    method: 'POST',
    headers: {
      host: 'bloomblossom.vercel.app',
      origin: 'null',
    },
  })
  assert.equal(isAllowedOrigin(nullOrigin), false)

  const crossSiteNoOrigin = new Request('https://bloomblossom.vercel.app/api/checkout', {
    method: 'POST',
    headers: {
      host: 'bloomblossom.vercel.app',
      'sec-fetch-site': 'cross-site',
    },
  })
  assert.equal(isAllowedOrigin(crossSiteNoOrigin), false)

  const badReferer = new Request('https://bloomblossom.vercel.app/api/checkout', {
    method: 'POST',
    headers: {
      host: 'bloomblossom.vercel.app',
      referer: 'https://evil.example/phish',
    },
  })
  assert.equal(isAllowedOrigin(badReferer), false)
})

test('readBoundedJson rejects oversized and invalid bodies', async () => {
  const bigReq = new Request('http://localhost/test', {
    method: 'POST',
    body: JSON.stringify({ data: 'x'.repeat(200) }),
  })
  const bigRes = await readBoundedJson(bigReq, 100)
  assert.equal(bigRes.ok, false)
  if (!bigRes.ok) assert.equal(bigRes.status, 413)

  const badJsonReq = new Request('http://localhost/test', {
    method: 'POST',
    body: '{bad json',
  })
  const badRes = await readBoundedJson(badJsonReq, 1024)
  assert.equal(badRes.ok, false)
  if (!badRes.ok) assert.equal(badRes.status, 400)

  const goodReq = new Request('http://localhost/test', {
    method: 'POST',
    body: JSON.stringify({ hello: 'world' }),
  })
  const goodRes = await readBoundedJson<{ hello: string }>(goodReq, 1024)
  assert.equal(goodRes.ok, true)
  if (goodRes.ok) assert.equal(goodRes.data.hello, 'world')
})

test('signed token embeds unique jti and getClientIp prevents IP spoofing', () => {
  const secret = 'test-secret-jti-check'
  const token1 = encodeSignedToken('customer', { uid: 'u1' }, 60, secret)
  const token2 = encodeSignedToken('customer', { uid: 'u1' }, 60, secret)
  const claims1 = verifySignedToken<{ uid: string; exp: number; jti?: string }>(token1, 'customer', secret)
  const claims2 = verifySignedToken<{ uid: string; exp: number; jti?: string }>(token2, 'customer', secret)
  assert.ok(claims1?.jti && claims1.jti.length >= 16)
  assert.notEqual(claims1?.jti, claims2?.jti)

  const prevCf = process.env.CLOUDFLARE_PROXY_ENABLED
  try {
    delete process.env.CLOUDFLARE_PROXY_ENABLED
    const spoofedHeaders = new Headers({
      'cf-connecting-ip': '1.2.3.4',
      'x-forwarded-for': '5.6.7.8, 192.0.2.5',
    })
    assert.equal(getClientIp(spoofedHeaders), '192.0.2.5')

    process.env.CLOUDFLARE_PROXY_ENABLED = 'true'
    const cfHeaders = new Headers({
      'cf-connecting-ip': '203.0.113.10',
      'x-vercel-forwarded-for': '198.51.100.2',
      'x-forwarded-for': '192.0.2.5',
    })
    assert.equal(getClientIp(cfHeaders), '203.0.113.10')
  } finally {
    if (prevCf !== undefined) process.env.CLOUDFLARE_PROXY_ENABLED = prevCf
    else delete process.env.CLOUDFLARE_PROXY_ENABLED
  }
})

test('isAllowedOrigin with requireExplicitOrigin blocks missing Origin and Referer headers', () => {
  const noOriginReq = new Request('https://bloomblossom.in/api/checkout', {
    method: 'POST',
    headers: {
      host: 'bloomblossom.in',
      'sec-fetch-site': 'same-origin',
    },
  })
  assert.equal(isAllowedOrigin(noOriginReq), true)
  assert.equal(isAllowedOrigin(noOriginReq, { requireExplicitOrigin: true }), false)

  const explicitSameOriginReq = new Request('https://bloomblossom.in/api/checkout', {
    method: 'POST',
    headers: {
      host: 'bloomblossom.in',
      origin: 'https://bloomblossom.in',
    },
  })
  assert.equal(isAllowedOrigin(explicitSameOriginReq, { requireExplicitOrigin: true }), true)
})

test('escapeCsvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=CMD|"/C calc"!A0'), `"'=CMD|""/C calc""!A0"`)
  assert.equal(escapeCsvCell('+1+1'), `"' +1+1"`.replace("' +", "'+"))
  assert.equal(escapeCsvCell('-2+3'), `"'-2+3"`)
  assert.equal(escapeCsvCell('@SUM(A1:A2)'), `"'@SUM(A1:A2)"`)
  assert.equal(escapeCsvCell('\tcmd'), `"'\tcmd"`)
  assert.equal(escapeCsvCell('Rose Bouquet'), `"Rose Bouquet"`)
})

test('extractCloudinaryPublicId parses Cloudinary URLs and ignores external origins', () => {
  assert.equal(
    extractCloudinaryPublicId(
      'https://res.cloudinary.com/demo/image/upload/v1700000000/bloom-blossom/products/bouquet-1.webp',
    ),
    'bloom-blossom/products/bouquet-1',
  )
  assert.equal(
    extractCloudinaryPublicId(
      'https://res.cloudinary.com/demo/image/upload/c_limit,w_1400/bloom-blossom/cat/rose.png',
    ),
    'bloom-blossom/cat/rose',
  )
  assert.equal(extractCloudinaryPublicId('https://example.com/images/rose.jpg'), null)
  assert.equal(extractCloudinaryPublicId('/images/local.jpg'), null)
})
