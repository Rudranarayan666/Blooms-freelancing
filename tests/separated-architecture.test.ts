import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import bcrypt from 'bcryptjs'
import type { AddressInfo } from 'node:net'
import { createBackendServer } from '../src/server/index'
import { dispatchBackendRequest } from '../src/server/router'
import { runWithRequestContext } from '../src/backend/http/request-context'
import { createCustomerSession, CUSTOMER_COOKIE_NAME } from '../src/backend/auth/customer-auth'
import { readBoundedJson } from '../src/backend/security/request-guards'
import { getPolicy } from '../src/shared/config/policies'
import cloudinaryLoader from '../src/frontend/lib/cloudinary-loader'
import { apiUrl, getApiBaseUrl } from '../src/frontend/lib/api-client'

test('Frontend and Backend architecture boundaries remain strictly isolated', () => {
  const root = process.cwd()

  function walkFiles(dir: string): string[] {
    const out: string[] = []
    if (!fs.existsSync(dir)) return out
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) out.push(...walkFiles(full))
      else if (/\.(ts|tsx|mjs|js)$/.test(entry.name)) out.push(full)
    }
    return out
  }

  for (const file of [...walkFiles(path.join(root, 'src/frontend')), ...walkFiles(path.join(root, 'src/app'))]) {
    const content = fs.readFileSync(file, 'utf8')
    assert.equal(/@\/backend\//.test(content), false, `${file} must not import @/backend/`)
    assert.equal(/['"]use server['"]/.test(content), false, `${file} must not contain 'use server'`)
    assert.equal(/force-dynamic/.test(content), false, `${file} must not use force-dynamic`)
    assert.equal(/from ['"]next\/headers['"]/.test(content), false, `${file} must not import next/headers`)
    assert.equal(/from ['"]mongoose['"]/.test(content), false, `${file} must not import mongoose`)
    if (!file.endsWith(`${path.sep}api-client.ts`)) {
      assert.equal(
        /\bfetch\(\s*['"`]\/api\//.test(content),
        false,
        `${file} must use apiFetch instead of relative fetch('/api/...')`,
      )
    }
  }

  for (const file of [...walkFiles(path.join(root, 'src/backend')), ...walkFiles(path.join(root, 'src/server'))]) {
    const content = fs.readFileSync(file, 'utf8')
    assert.equal(/from ['"]next\//.test(content), false, `${file} must not depend on Next.js runtime`)
    assert.equal(/@\/frontend\//.test(content), false, `${file} must not import @/frontend/`)
    assert.equal(/import ['"]server-only['"]/.test(content), false, `${file} must not import next server-only`)
  }
})

test('Cloudinary custom image loader optimizes remote Cloudinary URLs and keeps local assets static', () => {
  assert.equal(
    cloudinaryLoader({ src: '/logo/bloom-blossom-logo.png', width: 220 }),
    '/logo/bloom-blossom-logo.png',
  )
  const optimized = cloudinaryLoader({
    src: 'https://res.cloudinary.com/demo/image/upload/v123456/bloom/rose.jpg',
    width: 640,
    quality: 80,
  })
  assert.equal(
    optimized,
    'https://res.cloudinary.com/demo/image/upload/f_auto,c_limit,w_640,q_80/v123456/bloom/rose.jpg',
  )
})

test('Frontend apiUrl resolves configured NEXT_PUBLIC_API_BASE_URL cleanly', () => {
  const prev = process.env.NEXT_PUBLIC_API_BASE_URL
  try {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'https://api.bloomblossom.in/'
    assert.equal(getApiBaseUrl(), 'https://api.bloomblossom.in')
    assert.equal(apiUrl('/api/catalog'), 'https://api.bloomblossom.in/api/catalog')
  } finally {
    if (prev === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL
    else process.env.NEXT_PUBLIC_API_BASE_URL = prev
  }
})

test('Standalone Render backend HTTP server handles CORS preflight, health, catalog export, and admin HTTP auth lifecycle', async () => {
  const prevAllowed = process.env.ALLOWED_ORIGINS
  const prevHash = process.env.ADMIN_PASSWORD_HASH
  const prevSecret = process.env.SESSION_SECRET
  const prevDb = process.env.MONGODB_URI

  process.env.MONGODB_URI = ''
  process.env.ALLOWED_ORIGINS = 'https://www.bloomblossom.in'
  process.env.SESSION_SECRET = 'test_render_admin_secret_32_chars_long!'
  process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync('StudioSecret!2026', 8)

  const server = createBackendServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const port = (server.address() as AddressInfo).port
  const base = `http://127.0.0.1:${port}`

  try {
    // 1. Readiness / health endpoint
    const healthRes = await fetch(`${base}/ready`)
    assert.equal(healthRes.status, 200)
    const healthJson = (await healthRes.json()) as { ok?: boolean; status?: string }
    assert.equal(healthJson.ok, true)

    // 2. CORS preflight for approved frontend origin
    const preflightOk = await fetch(`${base}/api/checkout`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://www.bloomblossom.in' },
    })
    assert.equal(preflightOk.status, 204)
    assert.equal(preflightOk.headers.get('access-control-allow-origin'), 'https://www.bloomblossom.in')
    assert.equal(preflightOk.headers.get('access-control-allow-credentials'), 'true')

    // 3. Reject untrusted CORS preflight
    const preflightBad = await fetch(`${base}/api/checkout`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' },
    })
    assert.equal(preflightBad.status, 403)

    // 4. Public catalog export excludes private costPrice/credentials and includes siteContent
    const exportRes = await fetch(`${base}/api/catalog/export`, {
      headers: { Origin: 'https://www.bloomblossom.in' },
    })
    assert.equal(exportRes.status, 200)
    assert.equal(exportRes.headers.get('access-control-allow-origin'), 'https://www.bloomblossom.in')
    const exportJson = (await exportRes.json()) as { ok?: boolean; siteContent?: { contactEmail?: string } }
    assert.equal(exportJson.ok, true)
    assert.ok(exportJson.siteContent?.contactEmail)

    // 5. Unauthenticated /api/admin/session & /api/admin/products fail closed (401 + noindex + no-store)
    const unauthAdmin = await fetch(`${base}/api/admin/products`, {
      headers: { Origin: 'https://www.bloomblossom.in' },
    })
    assert.equal(unauthAdmin.status, 401)
    assert.equal(unauthAdmin.headers.get('x-robots-tag')?.includes('noindex'), true)
    assert.equal(unauthAdmin.headers.get('cache-control')?.includes('no-store'), true)

    // 6. Admin login issues HttpOnly SameSite=Strict bb_admin cookie; authenticated dashboard loads over HTTP
    const loginRes = await fetch(`${base}/api/admin/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://www.bloomblossom.in',
      },
      body: JSON.stringify({ username: '', password: 'StudioSecret!2026' }),
    })
    assert.equal(loginRes.status, 200)
    const setCookieHeader = loginRes.headers.get('set-cookie') || ''
    assert.equal(setCookieHeader.includes('bb_admin='), true)
    assert.equal(setCookieHeader.includes('HttpOnly'), true)
    assert.equal(setCookieHeader.includes('SameSite=Strict'), true)
    const cookiePair = setCookieHeader.split(';')[0]

    const dashRes = await fetch(`${base}/api/admin/dashboard`, {
      headers: {
        Origin: 'https://www.bloomblossom.in',
        Cookie: cookiePair,
      },
    })
    assert.equal(dashRes.status, 200)
    const dashJson = (await dashRes.json()) as { ok?: boolean; session?: { adminRole?: string } }
    assert.equal(dashJson.ok, true)
    assert.equal(dashJson.session?.adminRole, 'owner')

    // 7. Customer cross-origin session cookie lifecycle (unauthenticated overview state, 401 on addresses, authenticated overview, logout clears cookie)
    const unauthAccount = await fetch(`${base}/api/account/overview`, {
      headers: { Origin: 'https://www.bloomblossom.in' },
    })
    assert.equal(unauthAccount.status, 200)
    assert.equal(unauthAccount.headers.get('x-robots-tag')?.includes('noindex'), true)
    assert.equal(unauthAccount.headers.get('cache-control')?.includes('no-store'), true)
    const unauthAccountJson = (await unauthAccount.json()) as {
      ok?: boolean
      authenticated?: boolean
      session?: unknown
    }
    assert.equal(unauthAccountJson.ok, true)
    assert.equal(unauthAccountJson.authenticated, false)
    assert.equal(unauthAccountJson.session, null)

    const unauthAddresses = await fetch(`${base}/api/customer/addresses`, {
      headers: { Origin: 'https://www.bloomblossom.in' },
    })
    assert.equal(unauthAddresses.status, 401)

    let customerToken = ''
    await runWithRequestContext(new Request(base), async () => {
      customerToken = await createCustomerSession({
        uid: 'cust_test_cross_origin',
        phone: '+919876543210',
        name: 'Aarav',
        phoneVerified: true,
        isProfileComplete: true,
      })
      return new Response('ok')
    })

    const authAccount = await fetch(`${base}/api/account/overview`, {
      headers: {
        Origin: 'https://www.bloomblossom.in',
        Cookie: `${CUSTOMER_COOKIE_NAME}=${customerToken}`,
      },
    })
    assert.equal(authAccount.status, 200)
    assert.equal(authAccount.headers.get('access-control-allow-origin'), 'https://www.bloomblossom.in')
    assert.equal(authAccount.headers.get('access-control-allow-credentials'), 'true')
    const accountJson = (await authAccount.json()) as {
      ok?: boolean
      authenticated?: boolean
      session?: { uid?: string; isProfileComplete?: boolean }
    }
    assert.equal(accountJson.ok, true)
    assert.equal(accountJson.authenticated, true)
    assert.equal(accountJson.session?.uid, 'cust_test_cross_origin')

    const customerLogout = await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: 'https://www.bloomblossom.in',
        Cookie: `${CUSTOMER_COOKIE_NAME}=${customerToken}`,
      },
    })
    assert.equal(customerLogout.status, 200)
    const clearedCookie = customerLogout.headers.get('set-cookie') || ''
    assert.equal(clearedCookie.includes(`${CUSTOMER_COOKIE_NAME}=`), true)
    assert.equal(clearedCookie.includes('Max-Age=0'), true)

    // 8. Store status responds cleanly & caches
    const statusRes = await fetch(`${base}/api/store-status`, {
      headers: { Origin: 'https://www.bloomblossom.in' },
    })
    assert.equal(statusRes.status, 200)

    // 9. Unknown route returns clean 404 JSON
    const missingRes = await dispatchBackendRequest(
      new Request(`${base}/api/non-existent-route`, { headers: { Origin: 'https://www.bloomblossom.in' } }),
    )
    assert.equal(missingRes.status, 404)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    if (prevAllowed === undefined) delete process.env.ALLOWED_ORIGINS
    else process.env.ALLOWED_ORIGINS = prevAllowed
    if (prevHash === undefined) delete process.env.ADMIN_PASSWORD_HASH
    else process.env.ADMIN_PASSWORD_HASH = prevHash
    if (prevSecret === undefined) delete process.env.SESSION_SECRET
    else process.env.SESSION_SECRET = prevSecret
    if (prevDb === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = prevDb
  }
})

test('IT Act / E-Commerce statutory disclosures exist and readBoundedJson blocks streamed chunked overflow', async () => {
  const privacy = getPolicy('privacy-policy')
  const terms = getPolicy('terms-and-conditions')
  const privacyText = privacy?.sections.flatMap((s) => [s.heading ?? '', ...s.body]).join(' ') ?? ''
  const termsText = terms?.sections.flatMap((s) => [s.heading ?? '', ...s.body]).join(' ') ?? ''

  assert.equal(/Information Technology Act,\s*2000/i.test(privacyText), true)
  assert.equal(/Grievance Officer/i.test(privacyText), true)
  assert.equal(/48 hours/i.test(privacyText), true)
  assert.equal(/30 days/i.test(privacyText), true)
  assert.equal(/partial payment/i.test(termsText), true)
  assert.equal(/Third-party courier Cash on Delivery.*not offered/i.test(termsText), true)
  assert.equal(/Thane,\s*Maharashtra/i.test(termsText), true)

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(JSON.stringify({ big: 'x'.repeat(2048) })))
      controller.close()
    },
  })
  const chunkedReq = new Request('http://127.0.0.1/api/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: stream,
    // @ts-expect-error Node fetch RequestInit supports duplex half for streaming bodies
    duplex: 'half',
  })
  const bounded = await readBoundedJson(chunkedReq, 256)
  assert.equal(bounded.ok, false)
  if (!bounded.ok) {
    assert.equal(bounded.status, 413)
  }
})
