import 'server-only'
import { cookies } from 'next/headers'
import { createHmac, timingSafeEqual } from 'crypto'

import type { CustomerSession } from '@/types/auth'

const COOKIE_NAME = 'bb_customer'
const SESSION_MAX_AGE = 60 * 60 * 24 * 30 // 30 days
let warnedMissingDevSecret = false

export type { CustomerSession }

type CustomerTokenPayload = CustomerSession & {
  iat: number
  exp: number
}

function getSecret(): string {
  const secret = (process.env.CUSTOMER_SESSION_SECRET || process.env.SESSION_SECRET)?.trim()
  if (secret) return secret
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CUSTOMER_SESSION_SECRET or SESSION_SECRET must be set in production.')
  }
  if (!warnedMissingDevSecret) {
    warnedMissingDevSecret = true
    console.warn('[auth] SESSION_SECRET is not set; using an ephemeral dev-only customer secret.')
  }
  return 'dev-only-customer-session-secret-change-me'
}

function sign(payload: string) {
  return createHmac('sha256', getSecret()).update(`customer:${payload}`).digest('hex')
}

function encode(session: CustomerSession) {
  const now = Date.now()
  const data: CustomerTokenPayload = {
    ...session,
    iat: now,
    exp: now + SESSION_MAX_AGE * 1000,
  }
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url')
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
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<CustomerTokenPayload>
    if (
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null
    }
    return {
      uid: parsed.uid,
      phone: typeof parsed.phone === 'string' ? parsed.phone : null,
      ...(typeof parsed.name === 'string' ? { name: parsed.name } : {}),
    }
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
