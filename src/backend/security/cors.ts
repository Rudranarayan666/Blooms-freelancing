import { NextResponse } from 'next/server'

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

  const host = (
    req.headers.get('x-forwarded-host') ||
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
  const existingVary = res.headers.get('Vary')
  if (!existingVary) {
    res.headers.set('Vary', 'Origin')
  } else if (!existingVary.toLowerCase().includes('origin')) {
    res.headers.set('Vary', `${existingVary}, Origin`)
  }

  if (allowedOrigin) {
    res.headers.set('Access-Control-Allow-Origin', allowedOrigin)
    res.headers.set('Access-Control-Allow-Credentials', 'true')
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
    res.headers.set(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-CSRF-Token, X-Requested-With',
    )
    res.headers.set('Access-Control-Max-Age', '600')
  }

  return res
}

export function handleCorsPreflight(req: Request): NextResponse {
  const origin = req.headers.get('origin')
  const allowedOrigin = resolveAllowedCorsOrigin(req)
  if (origin && !allowedOrigin) {
    return NextResponse.json(
      { error: 'CORS origin denied' },
      { status: 403, headers: { Vary: 'Origin' } },
    )
  }
  const res = new NextResponse(null, { status: 204 })
  return applyCorsHeaders(res, req)
}
