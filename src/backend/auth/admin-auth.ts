import "server-only"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import bcrypt from "bcryptjs"
import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_MAX_AGE,
  encodeAdminToken,
  verifyAdminToken,
} from "@/backend/auth/admin-token"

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

export async function createSession() {
  const store = await cookies()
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
  store.delete(ADMIN_COOKIE_NAME)
}

export async function isAuthenticated() {
  const store = await cookies()
  const token = store.get(ADMIN_COOKIE_NAME)?.value
  return verifyAdminToken(token)
}

export async function requireAdminSession() {
  if (!(await isAuthenticated())) {
    redirect("/admin")
  }
}
