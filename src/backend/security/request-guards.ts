import 'server-only'

/**
 * Defense-in-depth same-origin check for browser-facing mutation routes.
 * Rejects explicit cross-site fetch metadata and mismatched Origin / Referer hosts.
 */
export function isAllowedOrigin(
  req: Request,
  options?: { requireExplicitOrigin?: boolean },
): boolean {
  const secFetchSite = req.headers.get('sec-fetch-site')?.toLowerCase().trim()
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false
  }

  const trustForwardedHost =
    process.env.VERCEL === '1' ||
    Boolean(process.env.VERCEL_ENV) ||
    process.env.CLOUDFLARE_PROXY_ENABLED === 'true' ||
    process.env.TRUST_X_FORWARDED_HOST === 'true'
  const rawHost = trustForwardedHost
    ? req.headers.get('x-forwarded-host') || req.headers.get('host')
    : req.headers.get('host')
  const host = rawHost?.split(',')[0]?.trim().toLowerCase()
  const allowedHosts = new Set<string>()
  if (host) allowedHosts.add(host)
  for (const envUrl of [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.CF_PAGES_URL,
  ]) {
    const trimmed = envUrl?.trim()
    if (!trimmed) continue
    try {
      allowedHosts.add(new URL(trimmed).host.toLowerCase())
    } catch {
      // ignore invalid URL
    }
  }
  const origin = req.headers.get('origin')

  if (origin) {
    if (origin === 'null' || allowedHosts.size === 0) return false
    try {
      const parsed = new URL(origin)
      if (!allowedHosts.has(parsed.host.toLowerCase())) return false
      const proto = req.headers.get('x-forwarded-proto')?.toLowerCase()
      const isLocalhost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
      if (process.env.NODE_ENV === 'production' && !isLocalhost && proto === 'https' && parsed.protocol !== 'https:') {
        return false
      }
      return true
    } catch {
      return false
    }
  }

  const referer = req.headers.get('referer')
  if (referer) {
    if (allowedHosts.size === 0) return false
    try {
      const parsed = new URL(referer)
      return allowedHosts.has(parsed.host.toLowerCase())
    } catch {
      return false
    }
  }

  if (options?.requireExplicitOrigin) {
    return false
  }
  return true
}

export async function readBoundedJson<T = unknown>(
  req: Request,
  maxBytes = 64 * 1024,
): Promise<{ ok: true; data: T } | { ok: false; status: 400 | 413; error: string }> {
  const contentLength = Number(req.headers.get('content-length') || 0)
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload too large' }
  }

  let rawText: string
  try {
    rawText = await req.text()
  } catch {
    return { ok: false, status: 400, error: 'Unable to read request body' }
  }

  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload too large' }
  }

  if (!rawText.trim()) {
    return { ok: false, status: 400, error: 'Empty request body' }
  }

  try {
    return { ok: true, data: JSON.parse(rawText) as T }
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON payload' }
  }
}
