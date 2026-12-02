import "server-only"
import { cookies } from "next/headers"
import { createHmac, timingSafeEqual } from "crypto"
import bcrypt from "bcryptjs"

const COOKIE_NAME = "bb_admin"
const SESSION_MAX_AGE = 60 * 60 * 24 // 24 hours
let warnedMissingDevSecret = false

type AdminTokenPayload = {
  role: "admin"
  iat: number
  exp: number
}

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

function getSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim()
  if (secret) return secret
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set in production.")
  }
  if (!warnedMissingDevSecret) {
    warnedMissingDevSecret = true
    console.warn("[auth] SESSION_SECRET is not set; using an ephemeral dev-only fallback.")
  }
  return "dev-only-admin-session-secret-change-me"
}

/** Constant-time comparison to avoid leaking timing information. */
function safeEqual(a: string, b: string) {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function signPayload(payload: string) {
  return createHmac("sha256", getSecret()).update(`admin:${payload}`).digest("hex")
}

function encodeToken(): string {
  const now = Date.now()
  const data: AdminTokenPayload = {
    role: "admin",
    iat: now,
    exp: now + SESSION_MAX_AGE * 1000,
  }
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url")
  return `${payload}.${signPayload(payload)}`
}

function verifyToken(token: string): boolean {
  const [payload, signature] = token.split(".")
  if (!payload || !signature) return false
  const expected = signPayload(payload)
  if (!safeEqual(signature, expected)) return false
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<AdminTokenPayload>
    return (
      parsed.role === "admin" &&
      typeof parsed.exp === "number" &&
      parsed.exp > Date.now()
    )
  } catch {
    return false
  }
}

export function checkPassword(input: string) {
  if (!input) return false
  const hash = getPasswordHash()
  if (!hash) return false
  return bcrypt.compareSync(input, hash)
}

export async function createSession() {
  const store = await cookies()
  store.set(COOKIE_NAME, encodeToken(), {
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
  return verifyToken(token)
}
