import { createHmac, timingSafeEqual } from "crypto"

export const ADMIN_COOKIE_NAME = "bb_admin"
export const ADMIN_SESSION_MAX_AGE = 60 * 60 * 24 // 24 hours
let warnedMissingDevSecret = false

type AdminTokenPayload = {
  role: "admin"
  iat: number
  exp: number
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

function safeEqual(a: string, b: string) {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function signPayload(payload: string) {
  return createHmac("sha256", getSecret()).update(`admin:${payload}`).digest("hex")
}

export function encodeAdminToken(): string {
  const now = Date.now()
  const data: AdminTokenPayload = {
    role: "admin",
    iat: now,
    exp: now + ADMIN_SESSION_MAX_AGE * 1000,
  }
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url")
  return `${payload}.${signPayload(payload)}`
}

export function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false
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
