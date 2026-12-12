import 'server-only'
import { cookies } from 'next/headers'
import {
  deriveDomainSecret,
  encodeSignedToken,
  getRuntimeDevSecret,
  resolveSigningSecret,
  verifySignedToken,
} from '@/backend/security/hmac-token'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { RevokedSubjectModel, RevokedTokenModel, UserModel } from '@/backend/database/models'
import type { CustomerSession } from '@/shared/types/auth'

const COOKIE_NAME = 'bb_customer'
const SESSION_MAX_AGE = 60 * 60 * 24 * 14 // 14 days

export type { CustomerSession }

type CustomerTokenPayload = CustomerSession & {
  jti: string
  iat: number
  exp: number
  tokenVersion?: number
}

function getSecret(): string {
  const dedicated = process.env.CUSTOMER_SESSION_SECRET?.trim()
  if (dedicated) {
    return resolveSigningSecret(
      ['CUSTOMER_SESSION_SECRET'],
      getRuntimeDevSecret('customer'),
      'customer',
    )
  }
  const base = resolveSigningSecret(
    ['SESSION_SECRET'],
    getRuntimeDevSecret('customer'),
    'customer',
  )
  return deriveDomainSecret(base, 'bloom-customer-session-v1')
}

function decode(token: string): CustomerTokenPayload | null {
  if (!token) return null
  const parsed = verifySignedToken<CustomerTokenPayload>(token, 'customer', getSecret())
  if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid) {
    return null
  }
  return parsed
}

export async function revokeCustomerSubject(
  uid: string,
  options?: { deleted?: boolean },
): Promise<void> {
  if (!uid || !isDbEnabled()) return
  await connectToDatabase()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + (SESSION_MAX_AGE + 86400) * 1000)
  await RevokedSubjectModel.updateOne(
    { subject: `customer:${uid}` },
    {
      $set: {
        revokedBefore: now,
        deleted: Boolean(options?.deleted),
        expiresAt,
      },
    },
    { upsert: true },
  )
}

export async function reactivateCustomerSubject(uid: string): Promise<void> {
  if (!uid || !isDbEnabled()) return
  await connectToDatabase()
  const cutoff = new Date(Date.now() - 5)
  const expiresAt = new Date(Date.now() + (SESSION_MAX_AGE + 86400) * 1000)
  await RevokedSubjectModel.updateOne(
    { subject: `customer:${uid}` },
    {
      $set: {
        revokedBefore: cutoff,
        deleted: false,
        expiresAt,
      },
    },
  )
}

async function revokeCustomerTokenIfPresent(token: string | undefined) {
  const parsed = token ? decode(token) : null
  if (!parsed?.jti || !isDbEnabled()) return
  try {
    await connectToDatabase()
    await RevokedTokenModel.updateOne(
      { jti: parsed.jti },
      { $setOnInsert: { jti: parsed.jti, expiresAt: new Date(parsed.exp) } },
      { upsert: true },
    )
  } catch {
    // non-fatal on logout/rotation
  }
}

export async function createCustomerSession(
  session: CustomerSession & { tokenVersion?: number },
) {
  const store = await cookies()
  await revokeCustomerTokenIfPresent(store.get(COOKIE_NAME)?.value)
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
  await revokeCustomerTokenIfPresent(store.get(COOKIE_NAME)?.value)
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

  if (!isDbEnabled()) {
    // Fail closed in production when shared revocation store is disabled
    if (process.env.NODE_ENV === 'production') return null
    return {
      uid: parsed.uid,
      phone: typeof parsed.phone === 'string' ? parsed.phone : null,
      ...(typeof parsed.name === 'string' ? { name: parsed.name } : {}),
    }
  }

  try {
    await connectToDatabase()
    const [revoked, subjectDoc, userDoc] = await Promise.all([
      RevokedTokenModel.exists({ jti: parsed.jti }),
      RevokedSubjectModel.findOne({ subject: `customer:${parsed.uid}` })
        .select('revokedBefore deleted')
        .lean<{ revokedBefore?: Date; deleted?: boolean }>(),
      UserModel.findOne({ uid: parsed.uid })
        .select('isBlocked tokenVersion')
        .lean<{ isBlocked?: boolean; tokenVersion?: number }>(),
    ])

    if (revoked) return null
    if (subjectDoc?.deleted) return null
    if (subjectDoc?.revokedBefore && parsed.iat < new Date(subjectDoc.revokedBefore).getTime()) {
      return null
    }
    if (!userDoc || userDoc.isBlocked) {
      return null
    }
    if (
      typeof parsed.tokenVersion === 'number' &&
      typeof userDoc.tokenVersion === 'number' &&
      parsed.tokenVersion < userDoc.tokenVersion
    ) {
      return null
    }
  } catch {
    // fail closed on revocation/block check error in production
    if (process.env.NODE_ENV === 'production') return null
  }

  return {
    uid: parsed.uid,
    phone: typeof parsed.phone === 'string' ? parsed.phone : null,
    ...(typeof parsed.name === 'string' ? { name: parsed.name } : {}),
  }
}
