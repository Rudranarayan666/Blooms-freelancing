import { safeCompareStrings } from '@/backend/security/hmac-token'

function parseOrigin(raw: string | undefined): string | null {
  const trimmed = raw?.trim()
  if (!trimmed) return null
  try {
    return new URL(trimmed).origin.toLowerCase()
  } catch {
    return null
  }
}

/**
 * Computes strictly allowlisted browser origins for cross-origin API calls
 * (e.g. Cloudflare Pages frontend calling Render backend). Never returns '*'.
 */
export function getConfiguredAllowedOrigins(): Set<string> {
  const origins = new Set<string>()
  const csv = process.env.ALLOWED_ORIGINS || ''
  for (const part of csv.split(',')) {
    const parsed = parseOrigin(part)
    if (parsed) origins.add(parsed)
  }

  for (const candidate of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.CF_PAGES_URL,
  ]) {
    const parsed = parseOrigin(candidate)
    if (parsed) origins.add(parsed)
  }

  return origins
}

export function resolveAllowedCorsOrigin(req: Request): string | null {
  const originHeader = req.headers.get('origin')?.trim()
  if (!originHeader || originHeader === 'null') return null

  let parsedOrigin: URL
  try {
    parsedOrigin = new URL(originHeader)
  } catch {
    return null
  }

  const normalized = parsedOrigin.origin.toLowerCase()
  const isLocal = parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1'

  if (process.env.NODE_ENV !== 'production' && isLocal) {
    return originHeader
  }

  const proxySecret = process.env.PROXY_SHARED_SECRET?.trim()
  const providedSecret = req.headers.get('x-bb-proxy-secret')?.trim() || ''
  const trustForwardedHost = proxySecret
    ? Boolean(providedSecret && safeCompareStrings(providedSecret, proxySecret))
    : process.env.VERCEL === '1' ||
      Boolean(process.env.VERCEL_ENV) ||
      process.env.TRUST_X_FORWARDED_HOST === 'true'
  const host = (
    (trustForwardedHost ? req.headers.get('x-forwarded-host') : null) ||
    req.headers.get('host') ||
    ''
  )
    .split(',')[0]
    ?.trim()
    .toLowerCase()

  if (host && parsedOrigin.host.toLowerCase() === host) {
    if (process.env.NODE_ENV === 'production' && !isLocal && parsedOrigin.protocol !== 'https:') {
      return null
    }
    return originHeader
  }

  const allowlist = getConfiguredAllowedOrigins()
  if (allowlist.has(normalized)) {
    if (process.env.NODE_ENV === 'production' && !isLocal && parsedOrigin.protocol !== 'https:') {
      return null
    }
    return originHeader
  }

  return null
}

export function applyCorsHeaders<T extends Response>(res: T, req: Request): T {
  const allowedOrigin = resolveAllowedCorsOrigin(req)
  const headers = new Headers(res.headers)
  const existingVary = headers.get('Vary')
  if (!existingVary) {
    headers.set('Vary', 'Origin')
  } else if (!existingVary.toLowerCase().includes('origin')) {
    headers.set('Vary', `${existingVary}, Origin`)
  }

  if (allowedOrigin) {
    headers.set('Access-Control-Allow-Origin', allowedOrigin)
    headers.set('Access-Control-Allow-Credentials', 'true')
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
    headers.set(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-CSRF-Token, X-Requested-With',
    )
    headers.set('Access-Control-Max-Age', '600')
  }

  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  }) as T
}

export function handleCorsPreflight(req: Request): Response {
  const originHeader = req.headers.get('origin')?.trim()
  const allowed = resolveAllowedCorsOrigin(req)
  if (originHeader && !allowed) {
    return applyCorsHeaders(
      new Response(JSON.stringify({ ok: false, error: 'CORS origin not allowed', code: 'CORS_FORBIDDEN' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }),
      req,
    )
  }

  const res = new Response(null, { status: 204 })
  return applyCorsHeaders(res, req)
}
