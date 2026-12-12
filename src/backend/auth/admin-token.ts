import {
  encodeSignedToken,
  getRuntimeDevSecret,
  resolveSigningSecret,
  verifySignedToken,
} from '@/backend/security/hmac-token'

export const ADMIN_COOKIE_NAME = 'bb_admin'
export const ADMIN_SESSION_MAX_AGE = 60 * 60 * 8 // 8 hours

export type AdminTokenPayload = {
  role: 'admin'
  jti: string
  iat: number
  exp: number
}

function getSecret(): string {
  return resolveSigningSecret(
    ['SESSION_SECRET'],
    getRuntimeDevSecret('admin'),
    'admin',
  )
}

export function encodeAdminToken(): string {
  return encodeSignedToken('admin', { role: 'admin' }, ADMIN_SESSION_MAX_AGE, getSecret())
}

export function parseAdminToken(token: string | undefined): AdminTokenPayload | null {
  if (!token) return null
  const parsed = verifySignedToken<AdminTokenPayload>(token, 'admin', getSecret())
  return parsed?.role === 'admin' ? parsed : null
}

export function verifyAdminToken(token: string | undefined): boolean {
  return parseAdminToken(token) !== null
}
