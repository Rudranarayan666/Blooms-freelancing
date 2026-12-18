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
import { logAuthEvent } from '@/backend/auth/auth-audit'
import { getRequestCookie, queueResponseCookie } from '@/backend/http/request-context'
import type { CustomerSession } from '@/shared/types/auth'

const COOKIE_NAME = 'bb_customer'
const SESSION_MAX_AGE = 60 * 60 * 24 * 14 // 14 days

export type { CustomerSession }

type CustomerTokenPayload = CustomerSession & {
  jti: string
  iat: number
  exp: number
  sessionVersion?: number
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
  session: CustomerSession & { sessionVersion?: number; tokenVersion?: number },
): Promise<string> {
  const version = session.sessionVersion ?? session.tokenVersion ?? 1
  const payload = {
    ...session,
    phoneVerified: Boolean(session.phoneVerified),
    sessionVersion: version,
    tokenVersion: version,
  }
  const token = encodeSignedToken('customer', payload, SESSION_MAX_AGE, getSecret())
  await revokeCustomerTokenIfPresent(getRequestCookie(COOKIE_NAME))
  queueResponseCookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE,
  })
  await logAuthEvent({
    event: 'session_created',
    uid: session.uid,
  })
  return token
}

export const CUSTOMER_COOKIE_NAME = COOKIE_NAME
export const CUSTOMER_SESSION_MAX_AGE = SESSION_MAX_AGE

export async function destroyCustomerSession() {
  const existingToken = getRequestCookie(COOKIE_NAME)
  const parsed = existingToken ? decode(existingToken) : null
  await revokeCustomerTokenIfPresent(existingToken)
  queueResponseCookie(COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  })
  if (parsed?.uid) {
    await logAuthEvent({ event: 'session_revoked', uid: parsed.uid })
  }
}

export async function logoutAllCustomerSessions(uid: string, ip?: string): Promise<void> {
  if (!uid) return
  if (isDbEnabled()) {
    await connectToDatabase()
    await Promise.all([
      UserModel.updateOne({ uid }, { $inc: { sessionVersion: 1, tokenVersion: 1 } }),
      revokeCustomerSubject(uid),
    ])
  }
  await destroyCustomerSession()
  await logAuthEvent({
    event: 'logout_all',
    uid,
    ip,
    reason: 'User signed out from all sessions/devices',
  })
}

function readCookieFromRequest(req: Request | undefined, name: string): string | undefined {
  const header = req?.headers.get('cookie')
  if (!header) return undefined
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    if (part.slice(0, eq).trim() === name) {
      const raw = part.slice(eq + 1).trim()
      try {
        return decodeURIComponent(raw)
      } catch {
        return raw
      }
    }
  }
  return undefined
}

export async function getCustomerSession(req?: Request): Promise<CustomerSession | null> {
  const token = getRequestCookie(COOKIE_NAME, req) ?? readCookieFromRequest(req, COOKIE_NAME)
  if (!token) return null
  const parsed = decode(token)
  if (!parsed) return null

  const parsedPhone = typeof parsed.phone === 'string' && parsed.phone.trim() ? parsed.phone.trim() : null
  const parsedEmail = typeof parsed.email === 'string' && parsed.email.trim() ? parsed.email.trim() : undefined
  const parsedPhoneVerified = parsed.phoneVerified !== false && Boolean(parsedPhone)

  if (!isDbEnabled()) {
    // Fail closed in production when shared revocation store is disabled
    if (process.env.NODE_ENV === 'production') return null
    return {
      uid: parsed.uid,
      phone: parsedPhone,
      ...(parsedEmail ? { email: parsedEmail } : {}),
      ...(typeof parsed.name === 'string' ? { name: parsed.name } : {}),
      phoneVerified: parsedPhoneVerified,
      ...(typeof parsed.isProfileComplete === 'boolean'
        ? { isProfileComplete: parsed.isProfileComplete }
        : {}),
    }
  }

  let resolvedProfileComplete =
    typeof parsed.isProfileComplete === 'boolean' ? parsed.isProfileComplete : true
  let resolvedName = typeof parsed.name === 'string' ? parsed.name : undefined
  let resolvedPhone: string | null = parsedPhone
  let resolvedEmail: string | undefined = parsedEmail
  let resolvedPhoneVerified = parsedPhoneVerified

  try {
    await connectToDatabase()
    const [revoked, subjectDoc, userDoc] = await Promise.all([
      RevokedTokenModel.exists({ jti: parsed.jti }),
      RevokedSubjectModel.findOne({ subject: `customer:${parsed.uid}` })
        .select('revokedBefore deleted')
        .lean<{ revokedBefore?: Date; deleted?: boolean }>(),
      UserModel.findOne({ uid: parsed.uid })
        .select(
          'phone isBlocked status phoneVerified isProfileComplete name email googleEmail authEmail sessionVersion tokenVersion',
        )
        .lean<{
          phone?: string | null
          isBlocked?: boolean
          status?: string
          phoneVerified?: boolean
          isProfileComplete?: boolean
          name?: string
          email?: string
          googleEmail?: string
          authEmail?: string
          sessionVersion?: number
          tokenVersion?: number
        }>(),
    ])

    if (revoked) return null
    if (subjectDoc?.deleted) return null
    if (subjectDoc?.revokedBefore && parsed.iat < new Date(subjectDoc.revokedBefore).getTime()) {
      return null
    }
    if (!userDoc || userDoc.isBlocked || userDoc.status === 'blocked' || userDoc.status === 'deleted') {
      return null
    }
    const dbVersion = userDoc.sessionVersion ?? userDoc.tokenVersion ?? 1
    const tokenVer = parsed.sessionVersion ?? parsed.tokenVersion ?? 1
    if (tokenVer < dbVersion) {
      return null
    }
    resolvedPhone =
      typeof userDoc.phone === 'string' && userDoc.phone.trim() ? userDoc.phone.trim() : null
    resolvedPhoneVerified = userDoc.phoneVerified === true && Boolean(resolvedPhone)
    resolvedEmail =
      (typeof userDoc.email === 'string' && userDoc.email.trim()) ||
      (typeof userDoc.googleEmail === 'string' && userDoc.googleEmail.trim()) ||
      (typeof userDoc.authEmail === 'string' && userDoc.authEmail.trim()) ||
      parsedEmail
    if (typeof userDoc.isProfileComplete === 'boolean') {
      resolvedProfileComplete = userDoc.isProfileComplete
    }
    if (userDoc.name) {
      resolvedName = userDoc.name
    }
  } catch {
    // fail closed on revocation/block check error in production
    if (process.env.NODE_ENV === 'production') return null
  }

  return {
    uid: parsed.uid,
    phone: resolvedPhone,
    ...(resolvedEmail ? { email: resolvedEmail } : {}),
    ...(resolvedName ? { name: resolvedName } : {}),
    phoneVerified: resolvedPhoneVerified,
    isProfileComplete: resolvedProfileComplete,
  }
}
