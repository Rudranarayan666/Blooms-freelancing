import 'server-only'
import { cookies } from 'next/headers'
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
import type { AdminRole } from '@/shared/types/commerce'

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

export function checkPassword(input: string) {
  if (!input) return false
  const hash = getPasswordHash()
  if (!hash) return false
  return bcrypt.compareSync(input, hash)
}

export async function authenticateAdminCredentials(
  usernameInput: string | undefined,
  password: string,
): Promise<{ ok: true; adminRole: AdminRole; adminId: string; displayName: string } | { ok: false }> {
  if (!password) return { ok: false }
  const username = usernameInput?.trim().toLowerCase() || ''
  const configuredOwnerUser = process.env.ADMIN_USERNAME?.trim().toLowerCase() || ''
  const isConfiguredOwner =
    !username || username === 'owner' || (Boolean(configuredOwnerUser) && username === configuredOwnerUser)

  if (username && !isConfiguredOwner && isDbEnabled()) {
    try {
      await connectToDatabase()
      const account = await AdminUserModel.findOne({ username })
        .select('active username displayName role passwordHash')
        .lean()
      if (account) {
        if (account.active && bcrypt.compareSync(password, account.passwordHash)) {
          await AdminUserModel.updateOne(
            { _id: account._id },
            { $set: { lastLoginAt: new Date() } },
          ).catch(() => null)
          return {
            ok: true,
            adminRole: (account.role as AdminRole) || 'staff',
            adminId: account.username,
            displayName: account.displayName || account.username,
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
    return { ok: false }
  }

  if (checkPassword(password)) {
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

export async function createSession(options?: { adminRole?: AdminRole; adminId?: string }) {
  const store = await cookies()
  await revokeAdminTokenIfPresent(store.get(ADMIN_COOKIE_NAME)?.value)
  store.set(ADMIN_COOKIE_NAME, encodeAdminToken(options), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: ADMIN_SESSION_MAX_AGE,
  })
}

export async function destroySession() {
  const store = await cookies()
  await revokeAdminTokenIfPresent(store.get(ADMIN_COOKIE_NAME)?.value)
  store.delete(ADMIN_COOKIE_NAME)
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies()
  const token = store.get(ADMIN_COOKIE_NAME)?.value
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
        .select('active role')
        .lean()
      if (!account || !account.active) return null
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

export async function isAuthenticated() {
  return (await getAdminSession()) !== null
}

export function isRoleAllowed(role: AdminRole, allowedRoles: readonly AdminRole[]): boolean {
  return allowedRoles.includes(role)
}

export async function requireAdminSession(): Promise<AdminSession> {
  const session = await getAdminSession()
  if (!session) {
    const { redirect } = await import('next/navigation')
    redirect('/admin')
  }
  return session!
}
