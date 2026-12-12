import "server-only"
import { cookies } from "next/headers"
import bcrypt from "bcryptjs"
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_MAX_AGE,
  encodeAdminToken,
  parseAdminToken,
} from "@/backend/auth/admin-token"
import { isDbEnabled } from "@/backend/config/env"
import { connectToDatabase } from "@/backend/database/mongodb"
import { RevokedTokenModel } from "@/backend/database/models"

/**
 * The hashed admin password must be provided via ADMIN_PASSWORD_HASH.
 * Fails closed when absent so no default password exists.
 */
function getPasswordHash(): string | null {
  const hash = process.env.ADMIN_PASSWORD_HASH?.trim()
  if (!hash) {
    console.error("[auth] ADMIN_PASSWORD_HASH is not configured.")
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

export async function createSession() {
  const store = await cookies()
  // Revoke previous session token before issuing rotated admin session
  await revokeAdminTokenIfPresent(store.get(ADMIN_COOKIE_NAME)?.value)
  store.set(ADMIN_COOKIE_NAME, encodeAdminToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE,
  })
}

export async function destroySession() {
  const store = await cookies()
  await revokeAdminTokenIfPresent(store.get(ADMIN_COOKIE_NAME)?.value)
  store.delete(ADMIN_COOKIE_NAME)
}

export async function isAuthenticated() {
  const store = await cookies()
  const token = store.get(ADMIN_COOKIE_NAME)?.value
  const parsed = parseAdminToken(token)
  if (!parsed) return false

  if (!isDbEnabled()) {
    // Fail closed in production when shared revocation store is absent
    return process.env.NODE_ENV !== "production"
  }

  try {
    await connectToDatabase()
    const [revoked, globalSubject] = await Promise.all([
      RevokedTokenModel.exists({ jti: parsed.jti }),
      RevokedTokenModel.exists({ jti: `admin_min_iat` }).catch(() => null),
    ])
    void globalSubject
    if (revoked) return false
  } catch {
    if (process.env.NODE_ENV === "production") return false
  }
  return true
}

export async function requireAdminSession() {
  if (!(await isAuthenticated())) {
    const { redirect } = await import("next/navigation")
    redirect("/admin")
  }
}
