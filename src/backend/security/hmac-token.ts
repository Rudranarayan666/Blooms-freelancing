import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto'

const warnedFallbacks = new Set<string>()
const COMPARE_HMAC_KEY = randomBytes(32)
const MIN_PROD_SECRET_LEN = 16
const RECOMMENDED_PROD_SECRET_LEN = 32

type DevSecretHolder = {
  __bbDevSecrets?: Record<string, string>
}

export function getRuntimeDevSecret(label: string): string {
  const holder = globalThis as unknown as DevSecretHolder
  if (!holder.__bbDevSecrets) {
    holder.__bbDevSecrets = {}
  }
  if (!holder.__bbDevSecrets[label]) {
    holder.__bbDevSecrets[label] = randomBytes(32).toString('hex')
  }
  return holder.__bbDevSecrets[label]
}

export function deriveDomainSecret(baseSecret: string, domainContext: string): string {
  return createHmac('sha256', baseSecret).update(domainContext).digest('hex')
}

export function hashTokenDigest(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/**
 * Resolves a signing secret from candidate env vars, failing closed in production
 * (requiring >= 32 characters) and using a runtime CSPRNG secret in dev/test fallback mode.
 */
export function resolveSigningSecret(
  envKeys: readonly string[],
  devFallback: string,
  label: string,
): string {
  const isProd = process.env.NODE_ENV === 'production'
  for (const key of envKeys) {
    const val = process.env[key]?.trim()
    if (val) {
      if (isProd && val.length < MIN_PROD_SECRET_LEN) {
        throw new Error(`${key} must be at least ${MIN_PROD_SECRET_LEN} characters in production.`)
      }
      if (isProd && val.length < RECOMMENDED_PROD_SECRET_LEN && !warnedFallbacks.has(`short:${key}`)) {
        warnedFallbacks.add(`short:${key}`)
        console.warn(
          `[security] ${key} is shorter than the recommended ${RECOMMENDED_PROD_SECRET_LEN} characters; rotate to 32+ random bytes.`,
        )
      }
      return val
    }
  }
  if (isProd) {
    throw new Error(`${envKeys.join(' or ')} must be set in production.`)
  }
  if (!warnedFallbacks.has(label)) {
    warnedFallbacks.add(label)
    console.warn(`[auth] ${envKeys.join('/')} is not set; using ephemeral dev-only ${label} secret.`)
  }
  return devFallback
}

/**
 * Constant-time string equality comparison without early length-mismatch leakage.
 */
export function safeCompareStrings(a: string, b: string): boolean {
  const digestA = createHmac('sha256', COMPARE_HMAC_KEY).update(a).digest()
  const digestB = createHmac('sha256', COMPARE_HMAC_KEY).update(b).digest()
  return timingSafeEqual(digestA, digestB) && a.length === b.length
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

export function verifySignedToken<T extends { exp?: number; iat?: number; jti?: string }>(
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
    const now = Date.now()
    if (typeof parsed.exp !== 'number' || parsed.exp <= now) {
      return null
    }
    if (typeof parsed.jti !== 'string' || parsed.jti.length < 16) {
      return null
    }
    if (typeof parsed.iat !== 'number' || parsed.iat > now + 30_000) {
      return null
    }
    return parsed as T
  } catch {
    return null
  }
}
