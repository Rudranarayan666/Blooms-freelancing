import { createHmac, randomUUID, timingSafeEqual } from 'crypto'

const warnedFallbacks = new Set<string>()

/**
 * Resolves a signing secret from candidate env vars, failing closed in production
 * and warning once per key in non-production fallback mode.
 */
export function resolveSigningSecret(
  envKeys: readonly string[],
  devFallback: string,
  label: string,
): string {
  for (const key of envKeys) {
    const val = process.env[key]?.trim()
    if (val) return val
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${envKeys.join(' or ')} must be set in production.`)
  }
  if (!warnedFallbacks.has(label)) {
    warnedFallbacks.add(label)
    console.warn(`[auth] ${envKeys.join('/')} is not set; using ephemeral dev-only ${label} secret.`)
  }
  return devFallback
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function signPayload(prefix: string, payload: string, secret: string): string {
  return createHmac('sha256', secret).update(`${prefix}:${payload}`).digest('hex')
}

export function encodeSignedToken<T extends Record<string, unknown>>(
  prefix: string,
  claims: T,
  maxAgeSeconds: number,
  secret: string,
): string {
  const now = Date.now()
  const body = {
    ...claims,
    jti: randomUUID(),
    iat: now,
    exp: now + maxAgeSeconds * 1000,
  }
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url')
  return `${payload}.${signPayload(prefix, payload, secret)}`
}

export function verifySignedToken<T extends { exp?: number }>(
  token: string | undefined,
  prefix: string,
  secret: string,
): T | null {
  if (!token) return null
  const dotIdx = token.indexOf('.')
  if (dotIdx <= 0) return null
  const payload = token.slice(0, dotIdx)
  const signature = token.slice(dotIdx + 1)
  if (!payload || !signature) return null

  const expected = signPayload(prefix, payload, secret)
  if (!safeCompareStrings(signature, expected)) return null

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<T>
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null
    }
    return parsed as T
  } catch {
    return null
  }
}
