import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { RateLimitModel } from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'
import { safeCompareStrings } from '@/backend/security/hmac-token'

const MAX_ENTRIES = 10_000
const rateLimits = new Map<string, { count: number; expires: number }>()

function pruneExpired(now: number) {
  for (const [key, entry] of rateLimits) {
    if (entry.expires <= now) {
      rateLimits.delete(key)
    }
  }
}

function sanitizeIpToken(raw: string | null | undefined, fromRight = false): string | null {
  if (!raw) return null
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean)
  const ordered = fromRight ? [...parts].reverse() : parts
  for (const candidate of ordered) {
    if (candidate.length <= 64 && /^[a-fA-F0-9:.]+$/.test(candidate)) {
      return candidate
    }
  }
  return null
}

export function getClientIp(reqHeaders: Headers): string {
  // Verify shared secret when fronted by our Cloudflare Pages /api/* proxy function.
  const proxySecret = process.env.PROXY_SHARED_SECRET?.trim()
  if (proxySecret) {
    const providedSecret = reqHeaders.get('x-bb-proxy-secret')?.trim() || ''
    if (providedSecret && safeCompareStrings(providedSecret, proxySecret)) {
      const proxiedIp = sanitizeIpToken(reqHeaders.get('x-bb-client-ip'))
      if (proxiedIp) return proxiedIp
      const cfIp = sanitizeIpToken(reqHeaders.get('cf-connecting-ip'))
      if (cfIp) return cfIp
    }
    return sanitizeIpToken(reqHeaders.get('x-forwarded-for'), true) || '127.0.0.1'
  }
  // Trust forwarding headers only from explicitly configured proxy infrastructure.
  if (process.env.CLOUDFLARE_PROXY_ENABLED === 'true') {
    const cfIp = sanitizeIpToken(reqHeaders.get('cf-connecting-ip'))
    if (cfIp) return cfIp
  }
  if (process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV)) {
    const vercelIp =
      sanitizeIpToken(reqHeaders.get('x-vercel-forwarded-for')) ||
      sanitizeIpToken(reqHeaders.get('x-real-ip'))
    if (vercelIp) return vercelIp
  }
  if (process.env.TRUST_X_REAL_IP === 'true') {
    const realIp = sanitizeIpToken(reqHeaders.get('x-real-ip'))
    if (realIp) return realIp
  }
  return sanitizeIpToken(reqHeaders.get('x-forwarded-for'), true) || '127.0.0.1'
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

  if (!record || record.expires <= now) {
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
  if (!record || record.expires <= Date.now()) return 0
  return Math.ceil((record.expires - Date.now()) / 1000)
}

export type RateLimitResult = {
  allowed: boolean
  remainingSeconds: number
}

/**
 * Non-incrementing read check for failure counters (e.g. only incremented on wrong password).
 */
export async function isRateLimitExceeded(
  identifier: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const now = Date.now()
  const windowId = Math.floor(now / windowMs)
  const windowEndMs = (windowId + 1) * windowMs
  const remainingSeconds = Math.max(1, Math.ceil((windowEndMs - now) / 1000))

  if (!isDbEnabled()) {
    const record = rateLimits.get(identifier)
    if (!record || record.expires <= now || record.count < limit) {
      return { allowed: true, remainingSeconds: 0 }
    }
    return { allowed: false, remainingSeconds: Math.max(1, Math.ceil((record.expires - now) / 1000)) }
  }

  try {
    await connectToDatabase()
    const bucketKey = `${identifier}:${windowId}`
    const doc = await RateLimitModel.findOne({ key: bucketKey }).select('count').lean<{ count?: number } | null>()
    const count = doc?.count ?? 0
    return {
      allowed: count < limit,
      remainingSeconds: count < limit ? 0 : remainingSeconds,
    }
  } catch {
    return { allowed: true, remainingSeconds: 0 }
  }
}

/**
 * Distributed fixed-window rate limiter backed by MongoDB atomic counters
 * (with TTL cleanup) and automatic in-memory fallback when DB is unavailable.
 */
export async function distributedRateLimit(
  identifier: string,
  limit: number,
  windowMs: number,
  options?: { failClosedInProd?: boolean; localOnly?: boolean },
): Promise<RateLimitResult> {
  const now = Date.now()
  const windowId = Math.floor(now / windowMs)
  const windowEndMs = (windowId + 1) * windowMs
  const remainingSeconds = Math.max(1, Math.ceil((windowEndMs - now) / 1000))
  const failClosed = Boolean(options?.failClosedInProd && process.env.NODE_ENV === 'production')

  if (options?.localOnly && !failClosed) {
    const allowed = rateLimit(identifier, limit, windowMs)
    return {
      allowed,
      remainingSeconds: allowed ? 0 : getRemainingTime(identifier) || remainingSeconds,
    }
  }

  if (!isDbEnabled()) {
    if (failClosed) {
      throw new AppError('Authentication rate-limit datastore unavailable.', 503, 'RATE_LIMIT_UNAVAILABLE')
    }
    const allowed = rateLimit(identifier, limit, windowMs)
    return {
      allowed,
      remainingSeconds: allowed ? 0 : getRemainingTime(identifier) || remainingSeconds,
    }
  }

  const bucketKey = `${identifier}:${windowId}`
  const expiresAt = new Date(windowEndMs + 5_000)

  try {
    await connectToDatabase()
    let doc
    try {
      doc = await RateLimitModel.findOneAndUpdate(
        { key: bucketKey },
        {
          $inc: { count: 1 },
          $setOnInsert: { key: bucketKey, expiresAt },
        },
        { upsert: true, returnDocument: 'after' },
      ).lean()
    } catch (err: unknown) {
      const code = (err as { code?: number } | null)?.code
      if (code === 11000) {
        doc = await RateLimitModel.findOneAndUpdate(
          { key: bucketKey },
          { $inc: { count: 1 } },
          { returnDocument: 'after' },
        ).lean()
      } else {
        throw err
      }
    }

    const count = doc?.count ?? 1
    return {
      allowed: count <= limit,
      remainingSeconds: count <= limit ? 0 : remainingSeconds,
    }
  } catch (error) {
    if (failClosed) {
      console.error('[rate-limit] Fail-closed triggered for production auth endpoint')
      throw new AppError('Authentication service temporarily unavailable.', 503, 'RATE_LIMIT_UNAVAILABLE')
    }
    console.warn('[rate-limit] MongoDB rate limiter fallback to memory:', error)
    const allowed = rateLimit(identifier, limit, windowMs)
    return {
      allowed,
      remainingSeconds: allowed ? 0 : getRemainingTime(identifier) || remainingSeconds,
    }
  }
}
