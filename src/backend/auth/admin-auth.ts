import bcrypt from 'bcryptjs'
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_MAX_AGE,
  encodeAdminToken,
  parseAdminToken,
} from '@/backend/auth/admin-token'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { AdminUserModel, RevokedTokenModel } from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'
import { getRequestCookie, queueResponseCookie } from '@/backend/http/request-context'
import type { AdminRole } from '@/shared/types/commerce'

export { ADMIN_COOKIE_NAME, ADMIN_SESSION_MAX_AGE }

export type AdminSession = {
  adminRole: AdminRole
  adminId: string
  jti: string
}

/**
 * The hashed primary owner password must be provided via ADMIN_PASSWORD_HASH.
 * Fails closed when absent so no default password exists.
 */
function getPasswordHash(): string | null {
  const hash = process.env.ADMIN_PASSWORD_HASH?.trim()
  if (!hash) {
    console.error('[auth] ADMIN_PASSWORD_HASH is not configured.')
    return null
  }
  return hash
}

const DUMMY_ADMIN_HASH = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'

export function checkPassword(input: string) {
  if (!input) return false
  const hash = getPasswordHash()
  if (!hash) return false
  return bcrypt.compareSync(input, hash)
}

async function checkPasswordAsync(input: string, hash: string): Promise<boolean> {
  if (!input || !hash) return false
  return bcrypt.compare(input, hash)
}

export async function authenticateAdminCredentials(
  usernameInput: string | undefined,
  password: string,
): Promise<
  | { ok: true; adminRole: AdminRole; adminId: string; displayName: string; tokenVersion?: number }
  | { ok: false }
> {
  if (!password) return { ok: false }
  const username = usernameInput?.trim().toLowerCase() || ''
  const configuredOwnerUser = process.env.ADMIN_USERNAME?.trim().toLowerCase() || ''
  const isConfiguredOwner =
    !username || username === 'owner' || (Boolean(configuredOwnerUser) && username === configuredOwnerUser)

  if (username && !isConfiguredOwner && isDbEnabled()) {
    try {
      await connectToDatabase()
      const account = await AdminUserModel.findOne({ username })
        .select('active username displayName role passwordHash tokenVersion')
        .lean<{
          _id: unknown
          active?: boolean
          username: string
          displayName?: string
          role?: string
          passwordHash: string
          tokenVersion?: number
        }>()
      if (account) {
        const matched = await checkPasswordAsync(password, account.passwordHash || DUMMY_ADMIN_HASH)
        if (account.active && matched) {
          await AdminUserModel.updateOne(
            { _id: account._id },
            { $set: { lastLoginAt: new Date() } },
          ).catch(() => null)
          return {
            ok: true,
            adminRole: (account.role as AdminRole) || 'staff',
            adminId: account.username,
            displayName: account.displayName || account.username,
            tokenVersion: typeof account.tokenVersion === 'number' ? account.tokenVersion : 1,
          }
        }
        return { ok: false }
      }
    } catch (error) {
      console.error('[auth] admin user lookup failed:', error)
      return { ok: false }
    }
  }

  if (!isConfiguredOwner && username !== 'admin') {
    await checkPasswordAsync(password, DUMMY_ADMIN_HASH)
    return { ok: false }
  }

  const ownerHash = getPasswordHash()
  if (ownerHash && (await checkPasswordAsync(password, ownerHash))) {
    return {
      ok: true,
      adminRole: 'owner',
      adminId: 'primary-owner',
      displayName: 'Studio Owner',
    }
  }
  return { ok: false }
}

async function revokeAdminTokenIfPresent(token: string | undefined) {
  const parsed = parseAdminToken(token)
  if (!parsed?.jti || !isDbEnabled()) return
  try {
    await connectToDatabase()
    await RevokedTokenModel.updateOne(
      { jti: parsed.jti },
      { $setOnInsert: { jti: parsed.jti, expiresAt: new Date(parsed.exp) } },
      { upsert: true },
    )
  } catch {
    // non-fatal during session rotation/logout
  }
}

export async function createSession(options?: {
  adminRole?: AdminRole
  adminId?: string
  tokenVersion?: number
}) {
  await revokeAdminTokenIfPresent(getRequestCookie(ADMIN_COOKIE_NAME))
  const token = encodeAdminToken(options)
  queueResponseCookie(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: ADMIN_SESSION_MAX_AGE,
  })
  return token
}

export async function destroySession() {
  await revokeAdminTokenIfPresent(getRequestCookie(ADMIN_COOKIE_NAME))
  queueResponseCookie(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  })
}

export async function getAdminSession(req?: Request): Promise<AdminSession | null> {
  const token = getRequestCookie(ADMIN_COOKIE_NAME, req)
  const parsed = parseAdminToken(token)
  if (!parsed) return null

  if (!isDbEnabled()) {
    if (process.env.NODE_ENV === 'production') return null
    return {
      adminRole: parsed.adminRole ?? 'owner',
      adminId: parsed.adminId ?? 'primary-owner',
      jti: parsed.jti,
    }
  }

  try {
    await connectToDatabase()
    const revoked = await RevokedTokenModel.exists({ jti: parsed.jti })
    if (revoked) return null

    if (parsed.adminId && parsed.adminId !== 'primary-owner') {
      const account = await AdminUserModel.findOne({ username: parsed.adminId })
        .select('active role tokenVersion')
        .lean<{ active?: boolean; role?: string; tokenVersion?: number }>()
      if (!account || !account.active) return null
      const dbTokenVer = typeof account.tokenVersion === 'number' ? account.tokenVersion : 1
      const tokenVer = typeof parsed.tokenVersion === 'number' ? parsed.tokenVersion : 1
      if (tokenVer < dbTokenVer) return null
      return {
        adminRole: (account.role as AdminRole) || 'staff',
        adminId: parsed.adminId,
        jti: parsed.jti,
      }
    }
  } catch {
    if (process.env.NODE_ENV === 'production') return null
  }

  return {
    adminRole: parsed.adminRole ?? 'owner',
    adminId: parsed.adminId ?? 'primary-owner',
    jti: parsed.jti,
  }
}

export async function isAuthenticated(req?: Request) {
  return (await getAdminSession(req)) !== null
}

export function isRoleAllowed(role: AdminRole, allowedRoles: readonly AdminRole[]): boolean {
  return allowedRoles.includes(role)
}

export async function requireAdminSession(req?: Request): Promise<AdminSession> {
  const session = await getAdminSession(req)
  if (!session) {
    throw new AppError('Admin authentication required.', 401, 'ADMIN_UNAUTHORIZED')
  }
  return session
}
