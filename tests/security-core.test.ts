import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeAdminToken, verifyAdminToken } from '../src/backend/auth/admin-token'
import { encodeSignedToken, verifySignedToken } from '../src/backend/security/hmac-token'
import { getClientIp, rateLimit } from '../src/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '../src/backend/security/request-guards'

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

test('getClientIp extracts valid client IP and rejects spoofed junk', () => {
  const h1 = new Headers({ 'x-vercel-forwarded-for': '203.0.113.5, 10.0.0.1' })
  assert.equal(getClientIp(h1), '203.0.113.5')

  const h2 = new Headers({ 'x-forwarded-for': 'not-an-ip!!;drop', 'x-real-ip': '198.51.100.9' })
  assert.equal(getClientIp(h2), '198.51.100.9')

  const h3 = new Headers()
  assert.equal(getClientIp(h3), '127.0.0.1')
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
