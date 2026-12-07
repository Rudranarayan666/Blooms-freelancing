import 'server-only'

/**
 * Defense-in-depth same-origin check for browser-facing mutation routes.
 * Rejects explicit cross-site fetch metadata and mismatched Origin / Referer hosts.
 */
export function isAllowedOrigin(req: Request): boolean {
  const secFetchSite = req.headers.get('sec-fetch-site')?.toLowerCase()
  if (secFetchSite === 'cross-site') {
    return false
  }

  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host'))?.toLowerCase()
  const origin = req.headers.get('origin')

  if (origin) {
    if (origin === 'null' || !host) return false
    try {
      const parsed = new URL(origin)
      if (parsed.host.toLowerCase() !== host) return false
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
    if (!host) return false
    try {
      const parsed = new URL(referer)
      return parsed.host.toLowerCase() === host
    } catch {
      return false
    }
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
