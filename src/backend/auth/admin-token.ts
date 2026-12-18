import {
  encodeSignedToken,
  getRuntimeDevSecret,
  resolveSigningSecret,
  verifySignedToken,
} from '@/backend/security/hmac-token'
import type { AdminRole } from '@/shared/types/commerce'

export const ADMIN_COOKIE_NAME = 'bb_admin'
export const ADMIN_SESSION_MAX_AGE = 60 * 60 * 8 // 8 hours

export type AdminTokenPayload = {
  role: 'admin'
  adminRole?: AdminRole
  adminId?: string
  tokenVersion?: number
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

export function encodeAdminToken(options?: {
  adminRole?: AdminRole
  adminId?: string
  tokenVersion?: number
}): string {
  return encodeSignedToken(
    'admin',
    {
      role: 'admin',
      adminRole: options?.adminRole ?? 'owner',
      adminId: options?.adminId ?? 'primary-owner',
      ...(typeof options?.tokenVersion === 'number' ? { tokenVersion: options.tokenVersion } : {}),
    },
    ADMIN_SESSION_MAX_AGE,
    getSecret(),
  )
}

export function parseAdminToken(token: string | undefined): AdminTokenPayload | null {
  if (!token) return null
  const parsed = verifySignedToken<AdminTokenPayload>(token, 'admin', getSecret())
  if (parsed?.role !== 'admin') return null
  const adminRole: AdminRole =
    parsed.adminRole === 'owner' || parsed.adminRole === 'admin' || parsed.adminRole === 'staff'
      ? parsed.adminRole
      : 'owner'
  return {
    ...parsed,
    adminRole,
    adminId: parsed.adminId || 'primary-owner',
  }
}

export function verifyAdminToken(token: string | undefined): boolean {
  return parseAdminToken(token) !== null
}
