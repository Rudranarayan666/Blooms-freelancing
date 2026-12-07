import {
  encodeSignedToken,
  resolveSigningSecret,
  verifySignedToken,
} from '@/backend/security/hmac-token'

export const ADMIN_COOKIE_NAME = 'bb_admin'
export const ADMIN_SESSION_MAX_AGE = 60 * 60 * 24 // 24 hours

type AdminTokenPayload = {
  role: 'admin'
  iat: number
  exp: number
}

function getSecret(): string {
  return resolveSigningSecret(
    ['SESSION_SECRET'],
    'dev-only-admin-session-secret-change-me',
    'admin',
  )
}

export function encodeAdminToken(): string {
  return encodeSignedToken('admin', { role: 'admin' }, ADMIN_SESSION_MAX_AGE, getSecret())
}

export function verifyAdminToken(token: string | undefined): boolean {
  const parsed = verifySignedToken<AdminTokenPayload>(token, 'admin', getSecret())
  return parsed?.role === 'admin'
}
