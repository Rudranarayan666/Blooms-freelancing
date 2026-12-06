import 'server-only'

const MAX_ENTRIES = 10_000
const rateLimits = new Map<string, { count: number; expires: number }>()

function pruneExpired(now: number) {
  for (const [key, entry] of rateLimits) {
    if (entry.expires < now) {
      rateLimits.delete(key)
    }
  }
}

export function getClientIp(reqHeaders: Headers): string {
  // Prefer edge/proxy-verified client IP headers (Cloudflare / Render / reverse proxies).
  const cfIp = reqHeaders.get('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp
  const realIp = reqHeaders.get('x-real-ip')?.trim()
  if (realIp) return realIp
  const vercelIp = reqHeaders.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
  if (vercelIp) return vercelIp
  const forwarded = reqHeaders.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return '127.0.0.1'
}

export function rateLimit(identifier: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  if (rateLimits.size > MAX_ENTRIES) {
    pruneExpired(now)
    if (rateLimits.size > MAX_ENTRIES) {
      const oldestKey = rateLimits.keys().next().value
      if (oldestKey) rateLimits.delete(oldestKey)
    }
  }

  const record = rateLimits.get(identifier)

  if (!record || record.expires < now) {
    rateLimits.set(identifier, { count: 1, expires: now + windowMs })
    return true
  }

  if (record.count >= limit) {
    return false
  }

  record.count += 1
  return true
}

export function getRemainingTime(identifier: string): number {
  const record = rateLimits.get(identifier)
  if (!record || record.expires < Date.now()) return 0
  return Math.ceil((record.expires - Date.now()) / 1000)
}
