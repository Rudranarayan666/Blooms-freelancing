import 'server-only'
import { cookies } from 'next/headers'
import {
  encodeSignedToken,
  resolveSigningSecret,
  verifySignedToken,
} from '@/backend/security/hmac-token'
import type { CustomerSession } from '@/shared/types/auth'

const COOKIE_NAME = 'bb_customer'
const SESSION_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

export type { CustomerSession }

type CustomerTokenPayload = CustomerSession & {
  iat: number
  exp: number
}

function getSecret(): string {
  return resolveSigningSecret(
    ['CUSTOMER_SESSION_SECRET', 'SESSION_SECRET'],
    'dev-only-customer-session-secret-change-me',
    'customer',
  )
}

function decode(token: string): CustomerSession | null {
  const parsed = verifySignedToken<CustomerTokenPayload>(token, 'customer', getSecret())
  if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid) {
    return null
  }
  return {
    uid: parsed.uid,
    phone: typeof parsed.phone === 'string' ? parsed.phone : null,
    ...(typeof parsed.name === 'string' ? { name: parsed.name } : {}),
  }
}

export async function createCustomerSession(session: CustomerSession) {
  const store = await cookies()
  const token = encodeSignedToken('customer', session, SESSION_MAX_AGE, getSecret())
  store.set(COOKIE_NAME, token, {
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
