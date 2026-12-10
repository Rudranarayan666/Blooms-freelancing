import 'server-only'
import { cookies } from 'next/headers'
import {
  encodeSignedToken,
  resolveSigningSecret,
  verifySignedToken,
} from '@/backend/security/hmac-token'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { RevokedTokenModel, UserModel } from '@/backend/database/models'
import type { CustomerSession } from '@/shared/types/auth'

const COOKIE_NAME = 'bb_customer'
const SESSION_MAX_AGE = 60 * 60 * 24 * 30 // 30 days

export type { CustomerSession }

type CustomerTokenPayload = CustomerSession & {
  jti?: string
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

function decode(token: string): CustomerTokenPayload | null {
  const parsed = verifySignedToken<CustomerTokenPayload>(token, 'customer', getSecret())
  if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid) {
    return null
  }
  return parsed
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
  const token = store.get(COOKIE_NAME)?.value
  const parsed = token ? decode(token) : null
  if (parsed?.jti && isDbEnabled()) {
    try {
      await connectToDatabase()
      await RevokedTokenModel.updateOne(
        { jti: parsed.jti },
        { $setOnInsert: { jti: parsed.jti, expiresAt: new Date(parsed.exp) } },
        { upsert: true },
      )
    } catch {
      // non-fatal on logout
    }
  }
  store.delete(COOKIE_NAME)
}

export async function getCustomerSession(): Promise<CustomerSession | null> {
  let store: Awaited<ReturnType<typeof cookies>>
  try {
    store = await cookies()
  } catch {
    return null
  }
  const token = store.get(COOKIE_NAME)?.value
  if (!token) return null
  const parsed = decode(token)
  if (!parsed) return null

  if (isDbEnabled()) {
    try {
      await connectToDatabase()
      const [revoked, userDoc] = await Promise.all([
        parsed.jti ? RevokedTokenModel.exists({ jti: parsed.jti }) : Promise.resolve(null),
        UserModel.findOne({ uid: parsed.uid }).select('isBlocked').lean<{ isBlocked?: boolean }>(),
      ])
      if (revoked || userDoc?.isBlocked) {
        return null
      }
    } catch {
      // fail closed on revocation/block check error in production
      if (process.env.NODE_ENV === 'production') return null
    }
  }

  return {
    uid: parsed.uid,
    phone: typeof parsed.phone === 'string' ? parsed.phone : null,
    ...(typeof parsed.name === 'string' ? { name: parsed.name } : {}),
  }
}
