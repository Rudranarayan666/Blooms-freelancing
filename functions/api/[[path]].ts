/**
 * Cloudflare Pages Function: same-domain API proxy.
 *
 * When `BACKEND_ORIGIN` is set on the Cloudflare Pages project, every `/api/*`
 * request on the website domain (for example https://www.bloomblossom.in/api/...)
 * is forwarded to the Render backend (for example https://bloomblossom-api.onrender.com).
 *
 * This keeps the whole app on ONE domain:
 * - No CORS is needed. Browser requests are same-origin.
 * - Session cookies (`bb_customer`, `bb_admin`) are first-party cookies.
 * - The `/admin` dashboard stays on the same domain at `/admin`.
 *
 * Set `NEXT_PUBLIC_API_BASE_URL` to empty on Cloudflare Pages when this proxy is used.
 * Set `ALLOWED_ORIGINS` on Render to the website origin(s).
 */

type PagesContext = {
  request: Request
  env: Record<string, string | undefined>
  waitUntil?: (promise: Promise<unknown>) => void
}

const PUBLIC_CACHEABLE_GET_PREFIXES = [
  '/api/catalog',
  '/api/store-config',
  '/api/store-status',
  '/api/hampers',
  '/api/reviews',
]

function isPublicCacheableGet(method: string, pathname: string): boolean {
  if (method !== 'GET') return false
  return PUBLIC_CACHEABLE_GET_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  )
}

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
])

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ ok: false, error: message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const rawOrigin = (context.env.BACKEND_ORIGIN || '').trim()
  if (!rawOrigin) {
    return jsonError('Backend origin is not configured.', 503)
  }

  let backendOrigin: URL
  try {
    backendOrigin = new URL(rawOrigin)
  } catch {
    return jsonError('Backend origin is not valid.', 503)
  }
  const isLocal = backendOrigin.hostname === 'localhost' || backendOrigin.hostname === '127.0.0.1'
  if (backendOrigin.protocol !== 'https:' && !isLocal) {
    return jsonError('Backend origin must use HTTPS.', 503)
  }

  const incoming = context.request
  const incomingUrl = new URL(incoming.url)
  if (!incomingUrl.pathname.startsWith('/api/')) {
    return jsonError('Not found', 404)
  }

  const targetUrl = new URL(
    `${backendOrigin.origin}${incomingUrl.pathname}${incomingUrl.search}`,
  )

  const headers = new Headers()
  incoming.headers.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (
      HOP_BY_HOP.has(lower) ||
      lower === 'x-forwarded-host' ||
      lower === 'x-forwarded-proto' ||
      lower === 'x-bb-client-ip' ||
      lower === 'x-bb-proxy-secret'
    ) {
      return
    }
    headers.set(key, value)
  })

  headers.set('x-forwarded-host', incomingUrl.host)
  headers.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''))
  const clientIp = incoming.headers.get('cf-connecting-ip')
  if (clientIp) {
    headers.set('x-forwarded-for', clientIp)
    headers.set('x-bb-client-ip', clientIp)
  }
  const proxySecret = (context.env.PROXY_SHARED_SECRET || '').trim()
  if (proxySecret) {
    headers.set('x-bb-proxy-secret', proxySecret)
  }

  const method = incoming.method.toUpperCase()
  const edgeCacheable = isPublicCacheableGet(method, incomingUrl.pathname)
  const cfCaches = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default
  const cacheKey = edgeCacheable ? new Request(incomingUrl.toString(), { method: 'GET' }) : null

  if (edgeCacheable && cfCaches && cacheKey) {
    try {
      const cached = await cfCaches.match(cacheKey)
      if (cached) return cached
    } catch {
      // fallback cleanly to upstream fetch
    }
  }

  const init: RequestInit = {
    method,
    headers,
    redirect: 'manual',
  }
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = incoming.body
  }

  let upstream: Response
  try {
    upstream = await fetch(targetUrl.toString(), init)
  } catch {
    return jsonError('Backend service is temporarily unavailable.', 502)
  }

  const responseHeaders = new Headers()
  const STRIP_RESPONSE_HEADERS = new Set([
    'set-cookie',
    'content-encoding',
    'content-length',
    'transfer-encoding',
    'connection',
    'keep-alive',
  ])
  upstream.headers.forEach((value, key) => {
    if (STRIP_RESPONSE_HEADERS.has(key.toLowerCase())) return
    responseHeaders.set(key, value)
  })

  const getSetCookie = (upstream.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie
  if (typeof getSetCookie === 'function') {
    for (const cookie of getSetCookie.call(upstream.headers)) {
      responseHeaders.append('set-cookie', cookie)
    }
  } else {
    const single = upstream.headers.get('set-cookie')
    if (single) responseHeaders.append('set-cookie', single)
  }

  const isNullBodyStatus = upstream.status === 204 || upstream.status === 205 || upstream.status === 304
  const outResponse = new Response(isNullBodyStatus ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  })

  if (
    edgeCacheable &&
    cfCaches &&
    cacheKey &&
    upstream.status === 200 &&
    !responseHeaders.has('set-cookie') &&
    /public/i.test(responseHeaders.get('cache-control') || '')
  ) {
    const putPromise = cfCaches.put(cacheKey, outResponse.clone()).catch(() => undefined)
    if (typeof context.waitUntil === 'function') {
      context.waitUntil(putPromise)
    }
  }

  return outResponse
}
