import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'crypto'
import bcrypt from 'bcryptjs'
import { connectToDatabase } from '@/backend/database/mongodb'
import {
  EmailOtpChallengeModel,
  SmsMonthlyQuotaModel,
  UserModel,
} from '@/backend/database/models'
import { getResendConfig, getResendMonthlyEmailCap, isDbEnabled } from '@/backend/config/env'
import { getRuntimeDevSecret, resolveSigningSecret } from '@/backend/security/hmac-token'
import { distributedRateLimit, isRateLimitExceeded } from '@/backend/security/rate-limit'
import { verifyTurnstileToken } from '@/backend/security/turnstile'
import {
  checkAndRecordAuthSpike,
  logAuthEvent,
  maskEmailAddress,
} from '@/backend/auth/auth-audit'
import { sendResendOtpEmail, type EmailOtpPurpose } from '@/backend/auth/resend'
import { AppError } from '@/backend/http/api-response'

export const EMAIL_OTP_RESEND_COOLDOWN_SECONDS = 60
export const EMAIL_OTP_TTL_SECONDS = 300 // 5 minutes
export const EMAIL_OTP_MAX_VERIFY_ATTEMPTS = 4
export const EMAIL_OTP_LOCKOUT_SECONDS = 15 * 60 // 15 minutes
export const EMAIL_OTP_15M_LIMIT = 4
export const EMAIL_OTP_DAILY_LIMIT = 10
export const EMAIL_OTP_IP_15M_LIMIT = 10
export const EMAIL_LOGIN_FAIL_15M_LIMIT = 6
export const EMAIL_LOGIN_IP_15M_LIMIT = 20

const BCRYPT_COST = 10
const DUMMY_PASSWORD_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'

export type AuthenticatedEmailIdentity = {
  uid: string
  phone: string | null
  phoneVerified: boolean
  email: string
  name: string
  firstName: string
  isProfileComplete: boolean
  sessionVersion: number
  isNewUser: boolean
}

export function normalizeCustomerEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

function getEmailHmacSecret(): string {
  const dedicated = process.env.EMAIL_HMAC_SECRET?.trim()
  if (dedicated && dedicated.length >= 16) return dedicated
  const phoneSecret = process.env.PHONE_HMAC_SECRET?.trim()
  if (phoneSecret && phoneSecret.length >= 16) {
    return createHmac('sha256', phoneSecret).update('email-hmac-domain-v1').digest('hex')
  }
  return resolveSigningSecret(
    ['EMAIL_HMAC_SECRET', 'PHONE_HMAC_SECRET'],
    getRuntimeDevSecret('email-hmac-key'),
    'email-hmac',
  )
}

export function hashEmailLookup(normalizedEmail: string): string {
  return createHmac('sha256', getEmailHmacSecret())
    .update(`email:v1:${normalizedEmail}`)
    .digest('hex')
}

function hashEmailOtpCode(challengeId: string, emailHash: string, otp: string): string {
  return createHmac('sha256', getEmailHmacSecret())
    .update(`email-otp:v1:${challengeId}:${emailHash}:${otp}`)
    .digest('hex')
}

function safeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  try {
    return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'))
  } catch {
    return false
  }
}

function generateSixDigitOtp(): string {
  return String(randomInt(100_000, 1_000_000))
}

function isSameUtcDay(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  )
}

function requireAuthDatabase(): void {
  if (!isDbEnabled()) {
    throw new AppError(
      'Account service is temporarily unavailable.',
      503,
      'AUTH_STORAGE_UNAVAILABLE',
    )
  }
}

async function verifyTurnstileOrAudit(
  token: string | undefined,
  emailMasked: string,
  ip: string,
): Promise<void> {
  try {
    await verifyTurnstileToken(token, ip)
  } catch (err) {
    await logAuthEvent({
      event: 'turnstile_rejected',
      emailMasked,
      ip,
      reason: (err as Error)?.message || 'Turnstile validation failed',
    })
    throw err
  }
}

async function reserveMonthlyEmailQuota(emailMasked: string, ip: string): Promise<string> {
  const cap = getResendMonthlyEmailCap()
  const now = new Date()
  const monthKey = `email:${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`

  try {
    const reserved = await SmsMonthlyQuotaModel.findOneAndUpdate(
      { monthKey, count: { $lt: cap } },
      {
        $inc: { count: 1 },
        $set: { capSnapshot: cap },
        $setOnInsert: { monthKey },
      },
      { upsert: true, returnDocument: 'after' },
    ).lean<{ count: number } | null>()

    if (reserved) return monthKey
  } catch (err: unknown) {
    if ((err as { code?: number } | null)?.code === 11000) {
      const retry = await SmsMonthlyQuotaModel.findOneAndUpdate(
        { monthKey, count: { $lt: cap } },
        { $inc: { count: 1 }, $set: { capSnapshot: cap } },
        { returnDocument: 'after' },
      ).lean<{ count: number } | null>()
      if (retry) return monthKey
    } else {
      throw err
    }
  }

  await logAuthEvent({
    event: 'email_monthly_cap_reached',
    emailMasked,
    ip,
    reason: 'RESEND_MONTHLY_EMAIL_CAP reached',
  })
  throw new AppError(
    'Email verification is temporarily unavailable right now. Please sign in with Google or Mobile OTP.',
    503,
    'EMAIL_MONTHLY_CAP_REACHED',
  )
}

async function releaseMonthlyEmailQuotaSlot(monthKey: string): Promise<void> {
  try {
    await SmsMonthlyQuotaModel.updateOne(
      { monthKey, count: { $gt: 0 } },
      { $inc: { count: -1 } },
    )
  } catch {
    // Non-fatal
  }
}

async function enforceEmailIpAndTurnstile(params: {
  rateKey: string
  limit: number
  emailMasked: string
  ip: string
  turnstileToken?: string
}): Promise<void> {
  const ipLimit = await distributedRateLimit(
    params.rateKey,
    params.limit,
    15 * 60 * 1000,
    { failClosedInProd: true },
  )
  if (!ipLimit.allowed) {
    await logAuthEvent({
      event: 'rate_limited',
      emailMasked: params.emailMasked,
      ip: params.ip,
      reason: `IP 15m limit exceeded (${params.rateKey})`,
    })
    await checkAndRecordAuthSpike(params.ip)
    throw new AppError(
      'Too many attempts from this network. Please wait 15 minutes and try again.',
      429,
      'RATE_LIMITED',
    )
  }

  await verifyTurnstileOrAudit(params.turnstileToken, params.emailMasked, params.ip)
}

async function upsertAndSendEmailOtp(params: {
  normalizedEmail: string
  purpose: EmailOtpPurpose
  ip: string
  isResend: boolean
  pendingName?: string
  pendingPasswordHash?: string
}): Promise<{ challengeId: string; cooldownSeconds: number; expiresInSeconds: number }> {
  requireAuthDatabase()
  const emailMasked = maskEmailAddress(params.normalizedEmail)
  const emailHash = hashEmailLookup(params.normalizedEmail)
  const challengeKey = `${params.purpose}:${emailHash}`

  await connectToDatabase()
  const now = new Date()
  const existing = await EmailOtpChallengeModel.findOne({ challengeKey }).lean<{
    challengeId: string
    pendingName?: string
    pendingPasswordHash?: string
    lockedUntil?: Date
    lastSentAt?: Date
    sendWindowCount?: number
    sendWindowStartedAt?: Date
    sendDailyCount?: number
    sendDailyResetAt?: Date
  } | null>()

  if (existing?.lockedUntil && new Date(existing.lockedUntil) > now) {
    const waitMin = Math.max(
      1,
      Math.ceil((new Date(existing.lockedUntil).getTime() - now.getTime()) / 60_000),
    )
    throw new AppError(
      `Verification temporarily locked after too many incorrect attempts. Try again in ${waitMin} minute(s).`,
      429,
      'EMAIL_OTP_LOCKED',
    )
  }

  if (existing?.lastSentAt) {
    const elapsedSec = Math.floor((now.getTime() - new Date(existing.lastSentAt).getTime()) / 1000)
    if (elapsedSec < EMAIL_OTP_RESEND_COOLDOWN_SECONDS) {
      const waitSec = EMAIL_OTP_RESEND_COOLDOWN_SECONDS - elapsedSec
      throw new AppError(
        `Please wait ${waitSec}s before requesting another code.`,
        429,
        'EMAIL_OTP_COOLDOWN',
      )
    }
  }

  if (params.isResend && !existing) {
    throw new AppError(
      'Your verification session expired. Please submit your email again.',
      400,
      'EMAIL_OTP_EXPIRED',
    )
  }

  const winStart = existing?.sendWindowStartedAt ? new Date(existing.sendWindowStartedAt) : now
  const winExpired = now.getTime() - winStart.getTime() >= 15 * 60 * 1000
  const nextWindowCount = (winExpired ? 0 : (existing?.sendWindowCount ?? 0)) + 1
  if (nextWindowCount > EMAIL_OTP_15M_LIMIT) {
    await logAuthEvent({
      event: 'rate_limited',
      emailMasked,
      ip: params.ip,
      reason: 'Email OTP 15m per-email limit exceeded',
      metadata: { scope: 'email_otp_15m' },
    })
    throw new AppError(
      'Too many verification codes requested for this email. Please wait 15 minutes.',
      429,
      'RATE_LIMITED',
    )
  }

  const dailyResetAt = existing?.sendDailyResetAt ? new Date(existing.sendDailyResetAt) : now
  const dailyExpired = !isSameUtcDay(dailyResetAt, now)
  const nextDailyCount = (dailyExpired ? 0 : (existing?.sendDailyCount ?? 0)) + 1
  if (nextDailyCount > EMAIL_OTP_DAILY_LIMIT) {
    await logAuthEvent({
      event: 'rate_limited',
      emailMasked,
      ip: params.ip,
      reason: 'Email OTP 24h cap exceeded',
      metadata: { scope: 'email_otp_daily' },
    })
    throw new AppError(
      'Daily email verification limit reached for this address. Please try tomorrow or sign in with Google/Mobile OTP.',
      429,
      'DAILY_LIMIT_EXCEEDED',
    )
  }

  const { expiryMinutes } = getResendConfig()
  const ttlMs = expiryMinutes * 60 * 1000
  const otp = generateSixDigitOtp()
  const challengeId = randomUUID()
  const otpHash = hashEmailOtpCode(challengeId, emailHash, otp)

  // Atomic cooldown claim before sending to prevent concurrent burst spam / billing loop
  const sendClaim = await distributedRateLimit(
    `email_otp_cd:${emailHash}:${params.purpose}`,
    1,
    EMAIL_OTP_RESEND_COOLDOWN_SECONDS * 1000,
    { failClosedInProd: true },
  )
  if (!sendClaim.allowed) {
    throw new AppError(
      `Please wait ${sendClaim.remainingSeconds}s before requesting another code.`,
      429,
      'EMAIL_OTP_COOLDOWN',
    )
  }

  const monthKey = await reserveMonthlyEmailQuota(emailMasked, params.ip)
  try {
    await sendResendOtpEmail({
      toEmail: params.normalizedEmail,
      otp,
      purpose: params.purpose,
      expiryMinutes,
    })
  } catch (err) {
    if (!(err instanceof AppError && err.code === 'EMAIL_TIMEOUT')) {
      await releaseMonthlyEmailQuotaSlot(monthKey)
    }
    throw err
  }

  const expiresAt = new Date(now.getTime() + ttlMs)
  const cleanupAt = new Date(now.getTime() + 26 * 60 * 60 * 1000)

  await EmailOtpChallengeModel.findOneAndUpdate(
    { challengeKey },
    {
      $set: {
        challengeId,
        challengeKey,
        emailHash,
        purpose: params.purpose,
        otpHash,
        attempts: 0,
        sendWindowCount: nextWindowCount,
        sendWindowStartedAt: winExpired ? now : winStart,
        sendDailyCount: nextDailyCount,
        sendDailyResetAt: dailyExpired ? now : dailyResetAt,
        lastSentAt: now,
        expiresAt,
        cleanupAt,
        ...(params.pendingName !== undefined
          ? { pendingName: params.pendingName }
          : existing?.pendingName !== undefined
            ? { pendingName: existing.pendingName }
            : {}),
        ...(params.pendingPasswordHash !== undefined
          ? { pendingPasswordHash: params.pendingPasswordHash }
          : existing?.pendingPasswordHash !== undefined
            ? { pendingPasswordHash: existing.pendingPasswordHash }
            : {}),
      },
      $unset: { consumedAt: '', lockedUntil: '' },
    },
    { upsert: true, returnDocument: 'after' },
  )

  await logAuthEvent({
    event: params.isResend ? 'email_otp_resent' : 'email_otp_sent',
    emailMasked,
    ip: params.ip,
    metadata: { purpose: params.purpose },
  })

  return {
    challengeId,
    cooldownSeconds: EMAIL_OTP_RESEND_COOLDOWN_SECONDS,
    expiresInSeconds: Math.floor(ttlMs / 1000),
  }
}

async function consumeEmailOtpChallenge(params: {
  normalizedEmail: string
  otp: string
  purpose: EmailOtpPurpose
  ip: string
}): Promise<{
  challengeId: string
  pendingName: string
  pendingPasswordHash: string
}> {
  requireAuthDatabase()
  const emailMasked = maskEmailAddress(params.normalizedEmail)
  const emailHash = hashEmailLookup(params.normalizedEmail)
  const challengeKey = `${params.purpose}:${emailHash}`

  const verifyIpRl = await distributedRateLimit(
    `email_otp_verify_ip:${params.ip}`,
    15,
    15 * 60 * 1000,
    { failClosedInProd: true },
  )
  if (!verifyIpRl.allowed) {
    throw new AppError(
      'Too many verification attempts from this network. Please wait 15 minutes.',
      429,
      'RATE_LIMITED',
    )
  }

  await connectToDatabase()
  const now = new Date()
  const challenge = await EmailOtpChallengeModel.findOne({ challengeKey }).lean<{
    challengeId: string
    pendingName?: string
    pendingPasswordHash?: string
    otpHash: string
    attempts?: number
    lockedUntil?: Date
    consumedAt?: Date
    expiresAt: Date
  } | null>()

  if (!challenge) {
    throw new AppError(
      'No active email code found. Please request a new code.',
      400,
      'EMAIL_OTP_NOT_FOUND',
    )
  }
  if (challenge.consumedAt) {
    throw new AppError(
      'This verification code has already been used. Please request a new one.',
      400,
      'EMAIL_OTP_USED',
    )
  }
  if (challenge.lockedUntil && new Date(challenge.lockedUntil) > now) {
    const waitMin = Math.max(
      1,
      Math.ceil((new Date(challenge.lockedUntil).getTime() - now.getTime()) / 60_000),
    )
    throw new AppError(
      `Too many incorrect attempts. Try again in ${waitMin} minute(s).`,
      429,
      'EMAIL_OTP_LOCKED',
    )
  }
  if (new Date(challenge.expiresAt) <= now) {
    throw new AppError(
      'Your verification code has expired. Please request a new code.',
      400,
      'EMAIL_OTP_EXPIRED',
    )
  }

  // Atomically increment attempts BEFORE comparing OTP hash to block parallel brute-force bursts
  const bumped = await EmailOtpChallengeModel.findOneAndUpdate(
    {
      challengeKey,
      challengeId: challenge.challengeId,
      consumedAt: { $exists: false },
      expiresAt: { $gt: now },
      attempts: { $lt: EMAIL_OTP_MAX_VERIFY_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after' },
  ).lean<{ attempts?: number } | null>()

  if (!bumped) {
    throw new AppError(
      'Too many incorrect attempts or code expired. Please request a new code.',
      429,
      'EMAIL_OTP_LOCKED',
    )
  }

  const expectedHash = hashEmailOtpCode(challenge.challengeId, emailHash, params.otp)
  const matches = safeCompareHex(expectedHash, challenge.otpHash)

  if (!matches) {
    const nextAttempts = bumped.attempts ?? EMAIL_OTP_MAX_VERIFY_ATTEMPTS
    if (nextAttempts >= EMAIL_OTP_MAX_VERIFY_ATTEMPTS) {
      const lockedUntil = new Date(now.getTime() + EMAIL_OTP_LOCKOUT_SECONDS * 1000)
      await EmailOtpChallengeModel.updateOne(
        { challengeKey, challengeId: challenge.challengeId },
        { $set: { lockedUntil } },
      )
      await logAuthEvent({
        event: 'email_otp_locked',
        emailMasked,
        ip: params.ip,
        reason: 'Email OTP locked after max failed attempts',
        metadata: { purpose: params.purpose },
      })
      throw new AppError(
        'Too many incorrect attempts. Email verification locked for 15 minutes.',
        429,
        'EMAIL_OTP_LOCKED',
      )
    }

    await logAuthEvent({
      event: 'email_otp_verify_failed',
      emailMasked,
      ip: params.ip,
      reason: 'Incorrect email OTP entered',
      metadata: { purpose: params.purpose, attempts: nextAttempts },
    })

    const left = Math.max(0, EMAIL_OTP_MAX_VERIFY_ATTEMPTS - nextAttempts)
    throw new AppError(
      `Incorrect verification code. ${left} attempt${left === 1 ? '' : 's'} remaining.`,
      401,
      'EMAIL_OTP_INVALID',
    )
  }

  // Atomic single-use claim — prevents concurrent submission replay & drops pending bcrypt hash
  const claimed = await EmailOtpChallengeModel.findOneAndUpdate(
    {
      challengeKey,
      challengeId: challenge.challengeId,
      consumedAt: { $exists: false },
      expiresAt: { $gt: now },
      $or: [
        { lockedUntil: { $exists: false } },
        { lockedUntil: null },
        { lockedUntil: { $lte: now } },
      ],
    },
    { $set: { consumedAt: now }, $unset: { pendingPasswordHash: '' } },
    { returnDocument: 'before' },
  ).lean<{ challengeId: string; pendingName?: string; pendingPasswordHash?: string } | null>()

  if (!claimed) {
    throw new AppError(
      'Verification code expired or already used. Please request a fresh code.',
      409,
      'EMAIL_OTP_USED',
    )
  }

  await logAuthEvent({
    event: 'email_otp_verified',
    emailMasked,
    ip: params.ip,
    metadata: { purpose: params.purpose },
  })

  return {
    challengeId: claimed.challengeId,
    pendingName: (claimed.pendingName || '').trim(),
    pendingPasswordHash: claimed.pendingPasswordHash || '',
  }
}

export async function startEmailSignup(params: {
  name: string
  email: string
  password: string
  ip: string
  turnstileToken?: string
}): Promise<{ challengeId: string; cooldownSeconds: number; expiresInSeconds: number }> {
  requireAuthDatabase()
  const normalizedEmail = normalizeCustomerEmail(params.email)
  await enforceEmailIpAndTurnstile({
    rateKey: `email_otp_ip:${params.ip}`,
    limit: EMAIL_OTP_IP_15M_LIMIT,
    emailMasked: maskEmailAddress(normalizedEmail),
    ip: params.ip,
    turnstileToken: params.turnstileToken,
  })
  await connectToDatabase()

  const existing = await UserModel.findOne({ authEmail: normalizedEmail })
    .select('uid')
    .lean<{ uid: string } | null>()

  if (existing) {
    throw new AppError(
      'An account with this email already exists. Please sign in or reset your password.',
      409,
      'EMAIL_ALREADY_REGISTERED',
    )
  }

  const passwordHash = await bcrypt.hash(params.password, BCRYPT_COST)
  return upsertAndSendEmailOtp({
    normalizedEmail,
    purpose: 'signup',
    ip: params.ip,
    isResend: false,
    pendingName: params.name.trim().slice(0, 100),
    pendingPasswordHash: passwordHash,
  })
}

export async function verifyEmailSignup(params: {
  email: string
  otp: string
  ip: string
}): Promise<AuthenticatedEmailIdentity> {
  const normalizedEmail = normalizeCustomerEmail(params.email)
  const verified = await consumeEmailOtpChallenge({
    normalizedEmail,
    otp: params.otp,
    purpose: 'signup',
    ip: params.ip,
  })

  if (!verified.pendingPasswordHash) {
    throw new AppError(
      'Signup session expired. Please register again.',
      400,
      'EMAIL_SIGNUP_EXPIRED',
    )
  }

  const cleanName = verified.pendingName.trim().slice(0, 100)
  const firstName = cleanName.split(/\s+/)[0] || ''
  const lastName = cleanName.split(/\s+/).slice(1).join(' ')
  const uid = `usr_${randomUUID()}`

  try {
    await UserModel.create({
      uid,
      authEmail: normalizedEmail,
      email: normalizedEmail,
      emailVerified: true,
      passwordHash: verified.pendingPasswordHash,
      passwordUpdatedAt: new Date(),
      phoneVerified: false,
      name: cleanName,
      firstName,
      lastName,
      addresses: [],
      isProfileComplete: Boolean(firstName),
      status: 'active',
      sessionVersion: 1,
      tokenVersion: 1,
      lastLoginAt: new Date(),
    })
  } catch (err: unknown) {
    if ((err as { code?: number } | null)?.code === 11000) {
      throw new AppError(
        'An account with this email already exists. Please sign in instead.',
        409,
        'EMAIL_ALREADY_REGISTERED',
      )
    }
    throw err
  }

  return {
    uid,
    phone: null,
    phoneVerified: false,
    email: normalizedEmail,
    name: cleanName,
    firstName,
    isProfileComplete: Boolean(firstName),
    sessionVersion: 1,
    isNewUser: true,
  }
}

export async function resendEmailOtp(params: {
  email: string
  purpose: EmailOtpPurpose
  ip: string
  turnstileToken?: string
}): Promise<{ challengeId: string; cooldownSeconds: number; expiresInSeconds: number }> {
  requireAuthDatabase()
  const normalizedEmail = normalizeCustomerEmail(params.email)
  await enforceEmailIpAndTurnstile({
    rateKey: `email_otp_ip:${params.ip}`,
    limit: EMAIL_OTP_IP_15M_LIMIT,
    emailMasked: maskEmailAddress(normalizedEmail),
    ip: params.ip,
    turnstileToken: params.turnstileToken,
  })
  return upsertAndSendEmailOtp({
    normalizedEmail,
    purpose: params.purpose,
    ip: params.ip,
    isResend: true,
  })
}

export async function loginWithEmailPassword(params: {
  email: string
  password: string
  ip: string
  turnstileToken?: string
}): Promise<AuthenticatedEmailIdentity> {
  requireAuthDatabase()
  const normalizedEmail = normalizeCustomerEmail(params.email)
  const emailMasked = maskEmailAddress(normalizedEmail)
  const emailHash = hashEmailLookup(normalizedEmail)

  await enforceEmailIpAndTurnstile({
    rateKey: `email_login_ip:${params.ip}`,
    limit: EMAIL_LOGIN_IP_15M_LIMIT,
    emailMasked,
    ip: params.ip,
    turnstileToken: params.turnstileToken,
  })

  const acctStatus = await isRateLimitExceeded(
    `email_login_fail:${emailHash}`,
    EMAIL_LOGIN_FAIL_15M_LIMIT,
    15 * 60 * 1000,
  )
  if (!acctStatus.allowed) {
    await logAuthEvent({
      event: 'rate_limited',
      emailMasked,
      ip: params.ip,
      reason: 'Email password login brute-force limit exceeded',
      metadata: { scope: 'email_login' },
    })
    await checkAndRecordAuthSpike(params.ip)
    throw new AppError(
      'Too many failed sign-in attempts. Please wait 15 minutes or reset your password.',
      429,
      'RATE_LIMITED',
    )
  }

  await connectToDatabase()
  const userDoc = await UserModel.findOne({ authEmail: normalizedEmail })
    .select(
      '+passwordHash uid authEmail email googleEmail phone phoneVerified emailVerified name firstName isProfileComplete isBlocked status sessionVersion tokenVersion',
    )
    .lean<{
      uid: string
      authEmail?: string
      email?: string
      googleEmail?: string
      phone?: string | null
      phoneVerified?: boolean
      emailVerified?: boolean
      passwordHash?: string
      name?: string
      firstName?: string
      isProfileComplete?: boolean
      isBlocked?: boolean
      status?: string
      sessionVersion?: number
      tokenVersion?: number
    } | null>()

  // Constant-time timing mitigation even when account does not exist
  const candidateHash = userDoc?.passwordHash || DUMMY_PASSWORD_HASH
  const passwordMatches = await bcrypt.compare(params.password, candidateHash)

  if (!userDoc || !userDoc.passwordHash || !passwordMatches) {
    await distributedRateLimit(`email_login_fail:${emailHash}`, EMAIL_LOGIN_FAIL_15M_LIMIT, 15 * 60 * 1000)
    await logAuthEvent({
      event: 'login_failed',
      ...(userDoc?.uid ? { uid: userDoc.uid } : {}),
      emailMasked,
      ip: params.ip,
      reason: 'Invalid email or password',
    })
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS')
  }

  if (userDoc.isBlocked || userDoc.status === 'blocked' || userDoc.status === 'deleted') {
    await logAuthEvent({
      event: 'blocked_login_attempt',
      uid: userDoc.uid,
      emailMasked,
      ip: params.ip,
      reason: 'Blocked customer attempted email password login',
    })
    throw new AppError('Account is currently restricted.', 403, 'ACCOUNT_BLOCKED')
  }

  if (!userDoc.emailVerified) {
    throw new AppError(
      'Please verify your email address before signing in.',
      403,
      'EMAIL_NOT_VERIFIED',
    )
  }

  await UserModel.updateOne({ uid: userDoc.uid }, { $set: { lastLoginAt: new Date() } })

  const cleanName = (userDoc.name || '').trim()
  const firstName = (userDoc.firstName || (cleanName ? cleanName.split(/\s+/)[0] : '')).trim()
  const phone = typeof userDoc.phone === 'string' && userDoc.phone.trim() ? userDoc.phone.trim() : null

  return {
    uid: userDoc.uid,
    phone,
    phoneVerified: Boolean(userDoc.phoneVerified && phone),
    email: userDoc.email || userDoc.authEmail || normalizedEmail,
    name: cleanName,
    firstName,
    isProfileComplete: Boolean(userDoc.isProfileComplete || firstName),
    sessionVersion: userDoc.sessionVersion ?? userDoc.tokenVersion ?? 1,
    isNewUser: false,
  }
}

/**
 * Initiates a password reset OTP email.
 * Always succeeds identically for unknown/non-password emails to prevent email enumeration.
 */
export async function startPasswordReset(params: {
  email: string
  ip: string
  turnstileToken?: string
}): Promise<{ cooldownSeconds: number; expiresInSeconds: number }> {
  requireAuthDatabase()
  const normalizedEmail = normalizeCustomerEmail(params.email)
  const emailMasked = maskEmailAddress(normalizedEmail)
  const { expiryMinutes } = getResendConfig()
  const genericResult = {
    cooldownSeconds: EMAIL_OTP_RESEND_COOLDOWN_SECONDS,
    expiresInSeconds: expiryMinutes * 60,
  }

  // Enforce IP rate limit + Turnstile upfront even if email is unknown
  const ipLimit = await distributedRateLimit(
    `email_reset_ip:${params.ip}`,
    EMAIL_OTP_IP_15M_LIMIT,
    15 * 60 * 1000,
    { failClosedInProd: true },
  )
  if (!ipLimit.allowed) {
    throw new AppError(
      'Too many reset attempts from this network. Please wait 15 minutes.',
      429,
      'RATE_LIMITED',
    )
  }

  await verifyTurnstileOrAudit(params.turnstileToken, emailMasked, params.ip)

  await connectToDatabase()
  const existing = await UserModel.findOne({ authEmail: normalizedEmail })
    .select('uid isBlocked status')
    .lean<{ uid: string; isBlocked?: boolean; status?: string } | null>()

  if (
    !existing ||
    existing.isBlocked ||
    existing.status === 'blocked' ||
    existing.status === 'deleted'
  ) {
    return genericResult
  }

  return upsertAndSendEmailOtp({
    normalizedEmail,
    purpose: 'reset',
    ip: params.ip,
    isResend: false,
  })
}

export async function completePasswordReset(params: {
  email: string
  otp: string
  newPassword: string
  ip: string
}): Promise<AuthenticatedEmailIdentity> {
  const normalizedEmail = normalizeCustomerEmail(params.email)
  await consumeEmailOtpChallenge({
    normalizedEmail,
    otp: params.otp,
    purpose: 'reset',
    ip: params.ip,
  })

  await connectToDatabase()
  const userDoc = await UserModel.findOne({ authEmail: normalizedEmail })
    .select(
      'uid authEmail email phone phoneVerified name firstName isProfileComplete isBlocked status sessionVersion tokenVersion',
    )
    .lean<{
      uid: string
      authEmail?: string
      email?: string
      phone?: string | null
      phoneVerified?: boolean
      name?: string
      firstName?: string
      isProfileComplete?: boolean
      isBlocked?: boolean
      status?: string
      sessionVersion?: number
      tokenVersion?: number
    } | null>()

  if (!userDoc || userDoc.isBlocked || userDoc.status === 'blocked' || userDoc.status === 'deleted') {
    throw new AppError('Unable to reset password for this account.', 400, 'RESET_UNAVAILABLE')
  }

  const nextHash = await bcrypt.hash(params.newPassword, BCRYPT_COST)
  const updated = await UserModel.findOneAndUpdate(
    { uid: userDoc.uid },
    {
      $set: {
        passwordHash: nextHash,
        passwordUpdatedAt: new Date(),
        emailVerified: true,
        lastLoginAt: new Date(),
      },
      $inc: { sessionVersion: 1, tokenVersion: 1 },
    },
    { returnDocument: 'after' },
  ).lean<{
    uid: string
    sessionVersion?: number
    tokenVersion?: number
  } | null>()

  await logAuthEvent({
    event: 'password_reset_success',
    uid: userDoc.uid,
    emailMasked: maskEmailAddress(normalizedEmail),
    ip: params.ip,
  })

  const cleanName = (userDoc.name || '').trim()
  const firstName = (userDoc.firstName || (cleanName ? cleanName.split(/\s+/)[0] : '')).trim()
  const phone = typeof userDoc.phone === 'string' && userDoc.phone.trim() ? userDoc.phone.trim() : null
  const nextVersion = updated?.sessionVersion ?? updated?.tokenVersion ?? (userDoc.sessionVersion ?? 1) + 1

  return {
    uid: userDoc.uid,
    phone,
    phoneVerified: Boolean(userDoc.phoneVerified && phone),
    email: userDoc.email || userDoc.authEmail || normalizedEmail,
    name: cleanName,
    firstName,
    isProfileComplete: Boolean(userDoc.isProfileComplete || firstName),
    sessionVersion: nextVersion,
    isNewUser: false,
  }
}
