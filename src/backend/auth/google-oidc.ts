import { createHash, randomBytes, randomUUID } from 'crypto'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { getGoogleOAuthConfig, isDbEnabled, isGoogleOAuthEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { OAuthTransactionModel, PendingGoogleLinkModel } from '@/backend/database/models'
import {
  deriveDomainSecret,
  encodeSignedToken,
  getRuntimeDevSecret,
  resolveSigningSecret,
  safeCompareStrings,
  verifySignedToken,
} from '@/backend/security/hmac-token'
import { AppError } from '@/backend/http/api-response'
import { logAuthEvent, maskEmailAddress } from '@/backend/auth/auth-audit'

export const OAUTH_TX_COOKIE_NAME = 'bb_oauth_tx'
export const PENDING_GOOGLE_LINK_COOKIE_NAME = 'bb_google_link'
export const OAUTH_TX_TTL_SECONDS = 600 // 10 minutes
export const PENDING_LINK_TTL_SECONDS = 600 // 10 minutes

const GOOGLE_DISCOVERY_URL = 'https://accounts.google.com/.well-known/openid-configuration'
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com']

type GoogleDiscoveryDoc = {
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
}

let cachedDiscovery: { doc: GoogleDiscoveryDoc; expiresAt: number } | null = null
let cachedJwks: { uri: string; getter: ReturnType<typeof createRemoteJWKSet> } | null = null

function sha256Base64Url(input: string): string {
  return createHash('sha256').update(input).digest('base64url')
}

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex')
}

function getOAuthTxSecret(): string {
  const base = resolveSigningSecret(
    ['CUSTOMER_SESSION_SECRET', 'SESSION_SECRET'],
    getRuntimeDevSecret('oauth-tx'),
    'oauth-tx',
  )
  return deriveDomainSecret(base, 'bloom-google-oauth-tx-v1')
}

function getPendingLinkSecret(): string {
  const base = resolveSigningSecret(
    ['CUSTOMER_SESSION_SECRET', 'SESSION_SECRET'],
    getRuntimeDevSecret('google-link'),
    'google-link',
  )
  return deriveDomainSecret(base, 'bloom-google-link-v1')
}

export function sanitizeRelativeReturnTo(raw: string | null | undefined): string {
  const trimmed = (raw || '').trim()
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return '/account'
  }
  if (/[\r\n]/.test(trimmed)) return '/account'
  return trimmed.slice(0, 200)
}

export async function getGoogleDiscovery(
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleDiscoveryDoc> {
  if (cachedDiscovery && cachedDiscovery.expiresAt > Date.now()) {
    return cachedDiscovery.doc
  }
  const res = await fetchImpl(GOOGLE_DISCOVERY_URL, {
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) {
    throw new AppError('Unable to reach Google OpenID configuration.', 503, 'GOOGLE_OIDC_UNAVAILABLE')
  }
  const doc = (await res.json()) as Partial<GoogleDiscoveryDoc>
  if (!doc.authorization_endpoint || !doc.token_endpoint || !doc.jwks_uri) {
    throw new AppError('Invalid Google OpenID discovery metadata.', 503, 'GOOGLE_OIDC_UNAVAILABLE')
  }
  const normalized: GoogleDiscoveryDoc = {
    authorization_endpoint: doc.authorization_endpoint,
    token_endpoint: doc.token_endpoint,
    jwks_uri: doc.jwks_uri,
  }
  cachedDiscovery = { doc: normalized, expiresAt: Date.now() + 60 * 60 * 1000 }
  return normalized
}

function getGoogleJwks(jwksUri: string) {
  if (!cachedJwks || cachedJwks.uri !== jwksUri) {
    cachedJwks = {
      uri: jwksUri,
      getter: createRemoteJWKSet(new URL(jwksUri), {
        cooldownDuration: 30_000,
        cacheMaxAge: 600_000,
      }),
    }
  }
  return cachedJwks.getter
}

export async function verifyGoogleIdToken(params: {
  idToken: string
  expectedNonce: string
  clientId: string
  jwksUri?: string
  jwksOverride?: Parameters<typeof jwtVerify>[1]
}): Promise<{ googleSub: string; googleEmail: string; googleName: string }> {
  const keyLookup =
    params.jwksOverride ?? getGoogleJwks(params.jwksUri || 'https://www.googleapis.com/oauth2/v3/certs')

  let payload: Record<string, unknown>
  try {
    const verified = await jwtVerify(params.idToken, keyLookup as Parameters<typeof jwtVerify>[1], {
      issuer: GOOGLE_ISSUERS,
      audience: params.clientId,
      clockTolerance: 30,
    })
    payload = verified.payload as Record<string, unknown>
  } catch {
    throw new AppError('Google sign-in verification failed.', 401, 'GOOGLE_ID_TOKEN_INVALID')
  }

  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : ''
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
  const googleName = typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : ''
  const emailVerified = payload.email_verified === true
  const nonce = typeof payload.nonce === 'string' ? payload.nonce : ''
  const iat = typeof payload.iat === 'number' ? payload.iat : 0
  const azp = typeof payload.azp === 'string' ? payload.azp.trim() : ''

  if (!sub || !email || !emailVerified) {
    throw new AppError(
      'Google account must have a verified email address.',
      401,
      'GOOGLE_EMAIL_UNVERIFIED',
    )
  }

  if (!nonce || !safeCompareStrings(sha256Hex(nonce), sha256Hex(params.expectedNonce))) {
    throw new AppError('Invalid authentication transaction nonce.', 401, 'GOOGLE_NONCE_MISMATCH')
  }

  if (!iat || iat * 1000 > Date.now() + 30_000) {
    throw new AppError('Invalid Google token issue timestamp.', 401, 'GOOGLE_ID_TOKEN_INVALID')
  }

  if (azp && azp !== params.clientId) {
    throw new AppError('Invalid Google client presenter.', 401, 'GOOGLE_ID_TOKEN_INVALID')
  }

  return { googleSub: sub, googleEmail: email, googleName }
}

/**
 * Initiates Google OIDC Authorization Code Flow with PKCE S256, state, and nonce.
 */
export async function startGoogleOAuthTransaction(params: {
  returnTo?: string | null
  ip?: string
  fetchImpl?: typeof fetch
}): Promise<{ authorizeUrl: string; txCookieToken: string }> {
  if (!isGoogleOAuthEnabled()) {
    throw new AppError('Google Sign-In is not configured yet.', 503, 'GOOGLE_NOT_CONFIGURED')
  }
  if (!isDbEnabled()) {
    throw new AppError('Authentication database is not configured.', 503, 'DB_DISABLED')
  }

  await connectToDatabase()
  const cfg = getGoogleOAuthConfig()
  const discovery = await getGoogleDiscovery(params.fetchImpl)

  const txId = randomUUID()
  const state = randomBytes(32).toString('base64url')
  const nonce = randomBytes(32).toString('base64url')
  const codeVerifier = randomBytes(32).toString('base64url')
  const codeChallenge = sha256Base64Url(codeVerifier)
  const returnTo = sanitizeRelativeReturnTo(params.returnTo)
  const expiresAt = new Date(Date.now() + OAUTH_TX_TTL_SECONDS * 1000)

  await OAuthTransactionModel.create({
    txId,
    provider: 'google',
    stateHash: sha256Hex(state),
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    returnTo,
    expiresAt,
  })

  const query = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  })

  const txCookieToken = encodeSignedToken(
    'oauth-tx',
    { txId },
    OAUTH_TX_TTL_SECONDS,
    getOAuthTxSecret(),
  )

  return {
    authorizeUrl: `${discovery.authorization_endpoint}?${query.toString()}`,
    txCookieToken,
  }
}

/**
 * Validates and consumes the OAuth transaction cookie + state once, exchanges the
 * authorization code with the stored PKCE verifier server-side, and cryptographically
 * verifies the returned Google ID token.
 */
export async function completeGoogleOAuthCallback(params: {
  txCookieToken: string | undefined
  code: string | null
  state: string | null
  ip?: string
  fetchImpl?: typeof fetch
  jwksOverride?: Parameters<typeof jwtVerify>[1]
}): Promise<{ googleSub: string; googleEmail: string; googleName: string; returnTo: string }> {
  if (!isGoogleOAuthEnabled()) {
    throw new AppError('Google Sign-In is not configured.', 503, 'GOOGLE_NOT_CONFIGURED')
  }
  if (!isDbEnabled()) {
    throw new AppError('Authentication database unavailable.', 503, 'DB_DISABLED')
  }

  const parsedCookie = verifySignedToken<{ txId: string; exp: number; iat: number; jti: string }>(
    params.txCookieToken,
    'oauth-tx',
    getOAuthTxSecret(),
  )
  if (!parsedCookie?.txId || !params.code || !params.state) {
    await logAuthEvent({
      event: 'google_auth_rejected',
      ip: params.ip,
      reason: 'Missing or invalid OAuth transaction cookie or callback params',
    })
    throw new AppError('Your Google sign-in session expired. Please try again.', 401, 'OAUTH_INVALID_TRANSACTION')
  }

  await connectToDatabase()
  const now = new Date()
  const expectedStateHash = sha256Hex(params.state)

  // Single atomic one-time consumption of the OAuth transaction
  const tx = await OAuthTransactionModel.findOneAndUpdate(
    {
      txId: parsedCookie.txId,
      stateHash: expectedStateHash,
      $or: [{ consumedAt: null }, { consumedAt: { $exists: false } }],
      expiresAt: { $gt: now },
    },
    { $set: { consumedAt: now } },
    { returnDocument: 'before' },
  ).lean<{
    txId: string
    nonceHash: string
    codeVerifier: string
    returnTo: string
  } | null>()

  if (!tx) {
    await logAuthEvent({
      event: 'google_auth_rejected',
      ip: params.ip,
      reason: 'OAuth transaction invalid, expired, state-mismatched, or already consumed',
    })
    throw new AppError('Invalid or expired Google sign-in request. Please try again.', 401, 'OAUTH_INVALID_TRANSACTION')
  }

  const cfg = getGoogleOAuthConfig()
  const fetchFn = params.fetchImpl ?? fetch
  const discovery = await getGoogleDiscovery(fetchFn)

  const tokenRes = await fetchFn(discovery.token_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: params.code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: tx.codeVerifier,
    }).toString(),
    signal: AbortSignal.timeout(8000),
  })

  const tokenJson = (await tokenRes.json().catch(() => null)) as {
    id_token?: string
    error?: string
  } | null

  if (!tokenRes.ok || !tokenJson?.id_token) {
    await logAuthEvent({
      event: 'google_auth_rejected',
      ip: params.ip,
      reason: 'Google token exchange rejected',
    })
    throw new AppError('Google sign-in could not be completed. Please try again.', 401, 'GOOGLE_TOKEN_EXCHANGE_FAILED')
  }

  // Extract raw nonce validation against stored nonceHash cleanly via jose verified payload
  const keyLookup = params.jwksOverride ?? getGoogleJwks(discovery.jwks_uri)
  let payload: Record<string, unknown>
  try {
    const verified = await jwtVerify(
      tokenJson.id_token,
      keyLookup as Parameters<typeof jwtVerify>[1],
      {
        issuer: GOOGLE_ISSUERS,
        audience: cfg.clientId,
        clockTolerance: 30,
      },
    )
    payload = verified.payload as Record<string, unknown>
  } catch {
    await logAuthEvent({
      event: 'google_auth_rejected',
      ip: params.ip,
      reason: 'Google ID token signature/iss/aud/exp verification failed',
    })
    throw new AppError('Google sign-in verification failed.', 401, 'GOOGLE_ID_TOKEN_INVALID')
  }

  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : ''
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
  const googleName = typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : ''
  const emailVerified = payload.email_verified === true
  const nonce = typeof payload.nonce === 'string' ? payload.nonce : ''
  const iat = typeof payload.iat === 'number' ? payload.iat : 0
  const azp = typeof payload.azp === 'string' ? payload.azp.trim() : ''

  if (!sub || !email || !emailVerified) {
    await logAuthEvent({
      event: 'google_auth_rejected',
      ip: params.ip,
      emailMasked: maskEmailAddress(email),
      reason: 'Missing sub or unverified Google email',
    })
    throw new AppError('Your Google account email must be verified.', 401, 'GOOGLE_EMAIL_UNVERIFIED')
  }

  if (!nonce || !safeCompareStrings(sha256Hex(nonce), tx.nonceHash)) {
    await logAuthEvent({
      event: 'google_auth_rejected',
      ip: params.ip,
      reason: 'OIDC nonce mismatch',
    })
    throw new AppError('Invalid sign-in session nonce. Please retry.', 401, 'GOOGLE_NONCE_MISMATCH')
  }

  if (!iat || iat * 1000 > Date.now() + 30_000) {
    await logAuthEvent({
      event: 'google_auth_rejected',
      ip: params.ip,
      reason: 'Google ID token iat invalid',
    })
    throw new AppError('Invalid Google token timestamp.', 401, 'GOOGLE_ID_TOKEN_INVALID')
  }

  if (azp && azp !== cfg.clientId) {
    await logAuthEvent({
      event: 'google_auth_rejected',
      ip: params.ip,
      reason: 'Google ID token azp mismatch',
    })
    throw new AppError('Invalid Google client presenter.', 401, 'GOOGLE_ID_TOKEN_INVALID')
  }

  return {
    googleSub: sub,
    googleEmail: email,
    googleName,
    returnTo: sanitizeRelativeReturnTo(tx.returnTo),
  }
}

export type PendingGoogleLinkClaims = {
  purpose: 'pending-google-link'
  pendingId: string
  googleSub: string
  googleEmail: string
  jti: string
  iat: number
  exp: number
}

/**
 * Creates a 10-minute single-use pending Google-link cookie + DB record.
 * Deliberately excludes phone, uid, customer role, or session claims.
 */
export async function createPendingGoogleLinkToken(params: {
  googleSub: string
  googleEmail: string
}): Promise<{ cookieToken: string; pendingId: string }> {
  await connectToDatabase()
  const pendingId = randomUUID()
  const expiresAt = new Date(Date.now() + PENDING_LINK_TTL_SECONDS * 1000)

  const cookieToken = encodeSignedToken(
    'google-link',
    {
      purpose: 'pending-google-link',
      pendingId,
      googleSub: params.googleSub,
      googleEmail: params.googleEmail,
    },
    PENDING_LINK_TTL_SECONDS,
    getPendingLinkSecret(),
  )

  const parsed = verifySignedToken<PendingGoogleLinkClaims>(
    cookieToken,
    'google-link',
    getPendingLinkSecret(),
  )
  if (!parsed) {
    throw new Error('Failed to verify freshly signed pending link token')
  }

  await PendingGoogleLinkModel.create({
    pendingId,
    jti: parsed.jti,
    googleSub: params.googleSub,
    googleEmail: params.googleEmail,
    expiresAt,
  })

  return { cookieToken, pendingId }
}

/**
 * Validates the signed pending Google-link cookie AND verifies it is active & unconsumed in DB.
 */
export async function verifyPendingGoogleLinkToken(
  cookieToken: string | undefined,
): Promise<PendingGoogleLinkClaims | null> {
  if (!cookieToken) return null
  const parsed = verifySignedToken<PendingGoogleLinkClaims>(
    cookieToken,
    'google-link',
    getPendingLinkSecret(),
  )
  if (
    !parsed ||
    parsed.purpose !== 'pending-google-link' ||
    !parsed.pendingId ||
    !parsed.googleSub ||
    !parsed.googleEmail
  ) {
    return null
  }

  if (!isDbEnabled()) return parsed

  await connectToDatabase()
  const doc = await PendingGoogleLinkModel.findOne({
    pendingId: parsed.pendingId,
    jti: parsed.jti,
    $or: [{ consumedAt: null }, { consumedAt: { $exists: false } }],
    expiresAt: { $gt: new Date() },
  })
    .select('pendingId googleSub googleEmail')
    .lean<{ pendingId: string; googleSub: string; googleEmail: string } | null>()

  if (!doc || doc.googleSub !== parsed.googleSub) {
    return null
  }
  return parsed
}

/**
 * Atomically consumes the pending Google-link token so it can never be replayed.
 */
export async function consumePendingGoogleLinkToken(claims: PendingGoogleLinkClaims): Promise<boolean> {
  await connectToDatabase()
  const res = await PendingGoogleLinkModel.findOneAndUpdate(
    {
      pendingId: claims.pendingId,
      jti: claims.jti,
      $or: [{ consumedAt: null }, { consumedAt: { $exists: false } }],
      expiresAt: { $gt: new Date() },
    },
    { $set: { consumedAt: new Date() } },
    { returnDocument: 'after' },
  ).lean()
  return Boolean(res)
}
