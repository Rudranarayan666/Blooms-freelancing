import 'server-only'
import { cookies } from 'next/headers'
import { createHmac, timingSafeEqual } from 'crypto'

const COOKIE_NAME = 'bb_customer'
const SESSION_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

export type CustomerSession = { uid: string; phone: string | null; name?: string }

function getSecret() {
  return process.env.SESSION_SECRET ?? 'bloom-blossom-customer-session'
}

function sign(payload: string) {
  return createHmac('sha256', getSecret()).update(payload).digest('hex')
}

function encode(session: CustomerSession) {
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url')
  return `${payload}.${sign(payload)}`
}

function decode(token: string): CustomerSession | null {
  const [payload, signature] = token.split('.')
  if (!payload || !signature) return null
  const expected = sign(payload)
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch {
    return null
  }
}

export async function createCustomerSession(session: CustomerSession) {
  const store = await cookies()
  store.set(COOKIE_NAME, encode(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  })
}

export async function destroyCustomerSession() {
  const store = await cookies()
  store.delete(COOKIE_NAME)
}

export async function getCustomerSession(): Promise<CustomerSession | null> {
  const store = await cookies()
  const token = store.get(COOKIE_NAME)?.value
  if (!token) return null
  return decode(token)
}
