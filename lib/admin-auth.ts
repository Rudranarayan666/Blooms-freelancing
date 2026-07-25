import { cookies } from "next/headers"
import { createHmac, timingSafeEqual } from "crypto"
import bcrypt from "bcryptjs"

const COOKIE_NAME = "bb_admin"
const SESSION_MAX_AGE = 60 * 60 * 24 // 24 hours

/**
 * The hashed admin password. In production this MUST be set via the
 * ADMIN_PASSWORD_HASH environment variable. A development fallback is used only
 * when the variable is absent so the dashboard remains previewable.
 */
function getPasswordHash() {
  return process.env.ADMIN_PASSWORD_HASH ?? bcrypt.hashSync("bloomblossom", 10)
}

function getSecret() {
  // Derive a stable signing secret.
  return process.env.SESSION_SECRET ?? "bloom-blossom-session"
}

/** Constant-time comparison to avoid leaking timing information. */
function safeEqual(a: string, b: string) {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function signToken() {
  return createHmac("sha256", getSecret()).update("authenticated").digest("hex")
}

export function checkPassword(input: string) {
  return bcrypt.compareSync(input, getPasswordHash())
}

export async function createSession() {
  const store = await cookies()
  store.set(COOKIE_NAME, signToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_MAX_AGE,
  })
}

export async function destroySession() {
  const store = await cookies()
  store.delete(COOKIE_NAME)
}

export async function isAuthenticated() {
  const store = await cookies()
  const token = store.get(COOKIE_NAME)?.value
  if (!token) return false
  return safeEqual(token, signToken())
}
