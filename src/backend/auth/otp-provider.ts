import { createHmac, randomUUID } from 'crypto'
import { connectToDatabase } from '@/backend/database/mongodb'
import { OtpChallengeModel, SmsMonthlyQuotaModel } from '@/backend/database/models'
import { getRuntimeDevSecret, resolveSigningSecret } from '@/backend/security/hmac-token'
import { distributedRateLimit } from '@/backend/security/rate-limit'
import {
  assertProductionAuthEnv,
  getMsg91MonthlyOtpCap,
  isDbEnabled,
  isMsg91VoiceFallbackEnabled,
} from '@/backend/config/env'
import { AppError } from '@/backend/http/api-response'
import { verifyTurnstileToken } from '@/backend/security/turnstile'
import { checkAndRecordAuthSpike, logAuthEvent } from '@/backend/auth/auth-audit'
import { retryMsg91Otp, sendMsg91Otp, verifyMsg91Otp } from '@/backend/auth/msg91'

export const OTP_RESEND_COOLDOWN_SECONDS = 60
export const OTP_TTL_SECONDS = 300 // 5 minutes
export const OTP_MAX_VERIFY_ATTEMPTS = 4
export const OTP_LOCKOUT_SECONDS = 15 * 60 // 15 minutes
export const OTP_PHONE_15M_LIMIT = 4
export const OTP_PHONE_DAILY_LIMIT = 10
export const OTP_IP_15M_LIMIT = 10

export type OtpResendChannel = 'sms' | 'voice'
export type OtpChallengePurpose = 'login' | 'google-link'

export type OtpSendResponse = {
  ok: true
  challengeId: string
  cooldownSeconds: number
  expiresInSeconds: number
}

export type OtpVerifyResponse = {
  ok: true
  phone: string
  challengeId: string
  purpose: OtpChallengePurpose
  pendingLinkId?: string
}

export interface OtpProvider {
  readonly id: 'msg91'
  sendOtp(params: {
    e164Phone: string
    ip: string
    turnstileToken?: string
    purpose?: OtpChallengePurpose
    pendingLinkId?: string
  }): Promise<OtpSendResponse>
  resendOtp(params: {
    e164Phone: string
    ip: string
    channel: OtpResendChannel
    turnstileToken?: string
  }): Promise<OtpSendResponse>
  verifyOtp(e164Phone: string, otp: string, ip: string): Promise<OtpVerifyResponse>
}

export function normalizeIndianPhoneDigits(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) return digits
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return digits.slice(2)
  }
  return null
}

/**
 * Strictly accepts Indian 10-digit numbers or +91/91 prefixed numbers starting with 6-9.
 * Rejects all non-Indian prefixes to prevent international SMS pumping.
 */
export function normalizeIndianE164(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed.startsWith('+') && !trimmed.startsWith('+91')) {
    return null
  }
  const digits = normalizeIndianPhoneDigits(trimmed)
  return digits ? `+91${digits}` : null
}

export function toMsg91Mobile(e164: string): string {
  return e164.replace(/^\+/, '')
}

export function maskIndianPhone(e164: string): string {
  const clean = e164.replace(/\D/g, '').slice(-10)
  return clean.length === 10 ? `******${clean.slice(-4)}` : '******'
}

/**
 * Independent HMAC secret for phone lookup keys — NEVER reuses session-signing secrets.
 */
function getIndependentPhoneHmacSecret(): string {
  return resolveSigningSecret(
    ['PHONE_HMAC_SECRET'],
    getRuntimeDevSecret('phone-hmac-key'),
    'phone-hmac',
  )
}

export function hashIndianPhone(e164: string, secretOverride?: string): string {
  const secret = secretOverride || getIndependentPhoneHmacSecret()
  return createHmac('sha256', secret)
    .update(`bb_phone_key_v1:${e164}`)
    .digest('hex')
}

export function getCandidatePhoneKeys(e164: string): {
  currentKey: string
  allKeys: string[]
  currentVersion: number
} {
  const currentKey = hashIndianPhone(e164)
  const verRaw = Number(process.env.PHONE_HMAC_KEY_VERSION)
  const currentVersion = Number.isInteger(verRaw) && verRaw >= 1 ? verRaw : 1
  const legacyCsv = process.env.PHONE_HMAC_LEGACY_SECRETS?.trim() || ''
  const legacyKeys = legacyCsv
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length >= 16)
    .map((s) => hashIndianPhone(e164, s))
  return {
    currentKey,
    allKeys: Array.from(new Set([currentKey, ...legacyKeys])),
    currentVersion,
  }
}

function startOfUtcNextDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0))
}

function currentMonthKey(now = new Date()): string {
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

async function assertDbReadyForOtp(): Promise<void> {
  assertProductionAuthEnv()
  if (!isDbEnabled()) {
    throw new AppError('Authentication database is not configured.', 503, 'DB_DISABLED')
  }
  await connectToDatabase()
}

/**
 * Shared atomic monthly SMS budget reservation.
 * Reserves a slot conservatively before calling MSG91 so concurrent instances
 * cannot exceed MSG91_MONTHLY_OTP_CAP even on timeouts.
 */
async function reserveMonthlySmsSlot(phoneHash: string, phoneMasked: string, ip: string): Promise<void> {
  const cap = getMsg91MonthlyOtpCap()
  const monthKey = currentMonthKey()

  try {
    const reserved = await SmsMonthlyQuotaModel.findOneAndUpdate(
      { monthKey, count: { $lt: cap } },
      {
        $inc: { count: 1 },
        $set: { capSnapshot: cap },
        $setOnInsert: { monthKey },
      },
      { upsert: true, returnDocument: 'after' },
    ).lean()

    if (reserved) return
  } catch (err: unknown) {
    const code = (err as { code?: number } | null)?.code
    if (code === 11000) {
      // Retry increment if another request won the initial insert race
      const retryReserved = await SmsMonthlyQuotaModel.findOneAndUpdate(
        { monthKey, count: { $lt: cap } },
        { $inc: { count: 1 }, $set: { capSnapshot: cap } },
        { returnDocument: 'after' },
      ).lean()
      if (retryReserved) return
    } else {
      throw err
    }
  }

  await logAuthEvent({
    event: 'sms_monthly_cap_reached',
    phoneMasked,
    phoneHash,
    ip,
    reason: `Monthly OTP SMS cap (${cap}) reached for ${monthKey}`,
  })
  throw new AppError(
    'SMS verification is temporarily unavailable due to high volume. Please contact studio support on WhatsApp for assistance.',
    503,
    'SMS_MONTHLY_CAP_REACHED',
  )
}

async function checkAndReserveSendQuota(params: {
  phoneHash: string
  phoneMasked: string
  ip: string
  isResend: boolean
}): Promise<void> {
  const { phoneHash, phoneMasked, ip, isResend } = params
  const ipRl = await distributedRateLimit(
    `otp_send_ip_${ip}`,
    OTP_IP_15M_LIMIT,
    15 * 60 * 1000,
    { failClosedInProd: true },
  )
  if (!ipRl.allowed) {
    await logAuthEvent({
      event: 'rate_limited',
      phoneMasked,
      phoneHash,
      ip,
      reason: 'Per-IP OTP send limit exceeded',
    })
    await checkAndRecordAuthSpike(ip)
    throw new AppError(
      `Too many OTP requests from this network. Please wait ${ipRl.remainingSeconds} seconds.`,
      429,
      'RATE_LIMITED',
    )
  }

  const now = new Date()
  const nowMs = now.getTime()
  const existing = await OtpChallengeModel.findOne({ phoneHash }).lean()

  if (existing?.lockedUntil && new Date(existing.lockedUntil).getTime() > nowMs) {
    const waitSec = Math.max(
      1,
      Math.ceil((new Date(existing.lockedUntil).getTime() - nowMs) / 1000),
    )
    throw new AppError(
      `Too many incorrect attempts. Please try again in ${waitSec} seconds.`,
      429,
      'OTP_LOCKED',
    )
  }

  if (existing?.lastSentAt) {
    const elapsedSec = Math.floor((nowMs - new Date(existing.lastSentAt).getTime()) / 1000)
    if (elapsedSec < OTP_RESEND_COOLDOWN_SECONDS) {
      const waitSec = OTP_RESEND_COOLDOWN_SECONDS - elapsedSec
      throw new AppError(
        `Please wait ${waitSec} seconds before requesting another OTP.`,
        429,
        'OTP_COOLDOWN',
      )
    }
  }

  const windowValid =
    existing?.sendWindowStartedAt &&
    nowMs - new Date(existing.sendWindowStartedAt).getTime() < 15 * 60 * 1000
  const nextWindowCount = (windowValid ? existing?.sendWindowCount ?? 0 : 0) + 1
  if (nextWindowCount > OTP_PHONE_15M_LIMIT) {
    await logAuthEvent({
      event: 'rate_limited',
      phoneMasked,
      phoneHash,
      ip,
      reason: 'Per-phone 15-minute OTP limit exceeded',
    })
    await checkAndRecordAuthSpike(ip)
    throw new AppError(
      'Too many OTP requests for this number. Please try again in 15 minutes.',
      429,
      'PHONE_RATE_LIMITED',
    )
  }

  const dailyValid =
    existing?.sendDailyResetAt && new Date(existing.sendDailyResetAt).getTime() > nowMs
  const nextDailyCount = (dailyValid ? existing?.sendDailyCount ?? 0 : 0) + 1
  if (nextDailyCount > OTP_PHONE_DAILY_LIMIT) {
    await logAuthEvent({
      event: 'rate_limited',
      phoneMasked,
      phoneHash,
      ip,
      reason: 'Per-phone daily OTP limit exceeded',
    })
    throw new AppError(
      'Daily OTP limit reached for this number. Please try again tomorrow.',
      429,
      'DAILY_OTP_LIMIT',
    )
  }

  if (isResend && (!existing || existing.consumedAt)) {
    throw new AppError(
      'No active OTP session to resend. Please request a fresh OTP.',
      400,
      'NO_ACTIVE_OTP',
    )
  }
}

async function persistChallengeAfterDispatch(params: {
  challengeId: string
  phoneHash: string
  providerReqId: string
  channel: OtpResendChannel
  purpose: OtpChallengePurpose
  pendingLinkId?: string
}): Promise<void> {
  const { phoneHash, challengeId, purpose, pendingLinkId } = params
  const now = new Date()
  const nowMs = now.getTime()
  const existing = await OtpChallengeModel.findOne({ phoneHash }).lean()

  const windowValid =
    existing?.sendWindowStartedAt &&
    nowMs - new Date(existing.sendWindowStartedAt).getTime() < 15 * 60 * 1000
  const sendWindowStartedAt =
    windowValid && existing?.sendWindowStartedAt ? new Date(existing.sendWindowStartedAt) : now
  const sendWindowCount = (windowValid ? existing?.sendWindowCount ?? 0 : 0) + 1

  const dailyValid =
    existing?.sendDailyResetAt && new Date(existing.sendDailyResetAt).getTime() > nowMs
  const sendDailyResetAt =
    dailyValid && existing?.sendDailyResetAt ? new Date(existing.sendDailyResetAt) : startOfUtcNextDay(now)
  const sendDailyCount = (dailyValid ? existing?.sendDailyCount ?? 0 : 0) + 1

  const expiresAt = new Date(nowMs + OTP_TTL_SECONDS * 1000)
  const cleanupAt = new Date(Math.max(sendDailyResetAt.getTime(), nowMs + 25 * 60 * 60 * 1000))

  await OtpChallengeModel.findOneAndUpdate(
    { phoneHash },
    {
      $set: {
        challengeId,
        purpose,
        pendingLinkId: pendingLinkId || '',
        provider: 'msg91',
        providerReqId: params.providerReqId,
        channel: params.channel,
        attempts: 0,
        sendWindowCount,
        sendWindowStartedAt,
        sendDailyCount,
        sendDailyResetAt,
        lastSentAt: now,
        expiresAt,
        cleanupAt,
      },
      $unset: {
        consumedAt: 1,
        lockedUntil: 1,
      },
    },
    { upsert: true, new: true },
  )
}

export class Msg91OtpProvider implements OtpProvider {
  readonly id = 'msg91' as const

  async sendOtp(params: {
    e164Phone: string
    ip: string
    turnstileToken?: string
    purpose?: OtpChallengePurpose
    pendingLinkId?: string
  }): Promise<OtpSendResponse> {
    await assertDbReadyForOtp()
    const { e164Phone, ip, turnstileToken, purpose = 'login', pendingLinkId } = params
    const phoneHash = hashIndianPhone(e164Phone)
    const phoneMasked = maskIndianPhone(e164Phone)

    // 1. Rate limits & cooldowns
    await checkAndReserveSendQuota({ phoneHash, phoneMasked, ip, isResend: false })

    // 2. Turnstile verification (with hostname/action + replay check) before touching MSG91
    try {
      await verifyTurnstileToken(turnstileToken, ip)
    } catch (err) {
      await logAuthEvent({
        event: 'turnstile_rejected',
        phoneMasked,
        phoneHash,
        ip,
        reason: (err as Error)?.message || 'Turnstile validation failed',
      })
      await checkAndRecordAuthSpike(ip)
      throw err
    }

    // 3. Global monthly SMS budget cap
    await reserveMonthlySmsSlot(phoneHash, phoneMasked, ip)

    // 4. Call MSG91
    const result = await sendMsg91Otp(toMsg91Mobile(e164Phone))
    const challengeId = randomUUID()
    await persistChallengeAfterDispatch({
      challengeId,
      phoneHash,
      providerReqId: result.requestId,
      channel: 'sms',
      purpose,
      pendingLinkId,
    })

    await logAuthEvent({
      event: 'otp_sent',
      phoneMasked,
      phoneHash,
      ip,
      metadata: { channel: 'sms', purpose },
    })

    return {
      ok: true,
      challengeId,
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      expiresInSeconds: OTP_TTL_SECONDS,
    }
  }

  async resendOtp(params: {
    e164Phone: string
    ip: string
    channel: OtpResendChannel
    turnstileToken?: string
  }): Promise<OtpSendResponse> {
    const { e164Phone, ip, channel, turnstileToken } = params
    if (channel === 'voice' && !isMsg91VoiceFallbackEnabled()) {
      throw new AppError(
        'Voice OTP retry is disabled. Please request a text SMS resend.',
        403,
        'VOICE_OTP_DISABLED',
      )
    }

    await assertDbReadyForOtp()
    const phoneHash = hashIndianPhone(e164Phone)
    const phoneMasked = maskIndianPhone(e164Phone)

    await checkAndReserveSendQuota({ phoneHash, phoneMasked, ip, isResend: true })

    try {
      await verifyTurnstileToken(turnstileToken, ip)
    } catch (err) {
      await logAuthEvent({
        event: 'turnstile_rejected',
        phoneMasked,
        phoneHash,
        ip,
        reason: (err as Error)?.message || 'Turnstile validation failed on resend',
      })
      await checkAndRecordAuthSpike(ip)
      throw err
    }

    await reserveMonthlySmsSlot(phoneHash, phoneMasked, ip)

    const existingChallenge = await OtpChallengeModel.findOne({ phoneHash }).lean()
    const msg91Channel = channel === 'voice' ? 'voice' : 'text'
    const result = await retryMsg91Otp(toMsg91Mobile(e164Phone), msg91Channel)
    const challengeId = existingChallenge?.challengeId || randomUUID()
    await persistChallengeAfterDispatch({
      challengeId,
      phoneHash,
      providerReqId: result.requestId,
      channel,
      purpose: (existingChallenge?.purpose as OtpChallengePurpose) || 'login',
      pendingLinkId: existingChallenge?.pendingLinkId || undefined,
    })

    await logAuthEvent({
      event: 'otp_resent',
      phoneMasked,
      phoneHash,
      ip,
      metadata: { channel },
    })

    return {
      ok: true,
      challengeId,
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      expiresInSeconds: OTP_TTL_SECONDS,
    }
  }

  async verifyOtp(e164Phone: string, otp: string, ip: string): Promise<OtpVerifyResponse> {
    await assertDbReadyForOtp()
    const phoneHash = hashIndianPhone(e164Phone)
    const phoneMasked = maskIndianPhone(e164Phone)

    const ipRl = await distributedRateLimit(`otp_verify_ip_${ip}`, 15, 15 * 60 * 1000, {
      failClosedInProd: true,
    })
    if (!ipRl.allowed) {
      await logAuthEvent({
        event: 'rate_limited',
        phoneMasked,
        phoneHash,
        ip,
        reason: 'Verify IP rate limit exceeded',
      })
      await checkAndRecordAuthSpike(ip)
      throw new AppError(
        `Too many verification attempts. Please try again in ${ipRl.remainingSeconds} seconds.`,
        429,
        'RATE_LIMITED',
      )
    }

    const now = new Date()
    // Single atomic read-and-increment guard: concurrent verify calls cannot bypass max attempts.
    const claimed = await OtpChallengeModel.findOneAndUpdate(
      {
        phoneHash,
        $or: [{ consumedAt: null }, { consumedAt: { $exists: false } }],
        expiresAt: { $gt: now },
        attempts: { $lt: OTP_MAX_VERIFY_ATTEMPTS },
        $and: [
          {
            $or: [{ lockedUntil: null }, { lockedUntil: { $exists: false } }, { lockedUntil: { $lte: now } }],
          },
        ],
      },
      { $inc: { attempts: 1 } },
      { new: true },
    ).lean()

    if (!claimed) {
      const current = await OtpChallengeModel.findOne({ phoneHash }).lean()
      await logAuthEvent({
        event: 'otp_verify_failed',
        phoneMasked,
        phoneHash,
        ip,
        reason: !current
          ? 'No OTP challenge found'
          : current.consumedAt
            ? 'OTP already consumed'
            : current.lockedUntil && new Date(current.lockedUntil).getTime() > now.getTime()
              ? 'Account OTP locked'
              : new Date(current.expiresAt).getTime() <= now.getTime()
                ? 'OTP expired'
                : 'Max attempts reached',
      })
      await checkAndRecordAuthSpike(ip)

      if (current?.lockedUntil && new Date(current.lockedUntil).getTime() > now.getTime()) {
        const waitSec = Math.max(
          1,
          Math.ceil((new Date(current.lockedUntil).getTime() - now.getTime()) / 1000),
        )
        throw new AppError(
          `Too many incorrect attempts. Please try again in ${waitSec} seconds.`,
          429,
          'OTP_LOCKED',
        )
      }
      if (current && !current.consumedAt && new Date(current.expiresAt).getTime() <= now.getTime()) {
        throw new AppError(
          'Your OTP has expired. Please request a new OTP.',
          400,
          'OTP_EXPIRED',
        )
      }
      if (current && !current.consumedAt && (current.attempts ?? 0) >= OTP_MAX_VERIFY_ATTEMPTS) {
        const lockUntil = new Date(now.getTime() + OTP_LOCKOUT_SECONDS * 1000)
        await OtpChallengeModel.updateOne(
          { phoneHash, lockedUntil: { $exists: false } },
          { $set: { lockedUntil: lockUntil } },
        )
        throw new AppError(
          'Too many incorrect attempts. Please wait 15 minutes before trying again.',
          429,
          'OTP_LOCKED',
        )
      }
      throw new AppError(
        'Please request a new OTP before verifying.',
        400,
        'OTP_INVALID_OR_USED',
      )
    }

    const msg91Result = await verifyMsg91Otp(toMsg91Mobile(e164Phone), otp)

    if (!msg91Result.verified) {
      if ((claimed.attempts ?? 0) >= OTP_MAX_VERIFY_ATTEMPTS) {
        const lockedUntil = new Date(Date.now() + OTP_LOCKOUT_SECONDS * 1000)
        await OtpChallengeModel.updateOne({ phoneHash }, { $set: { lockedUntil } })
        await logAuthEvent({
          event: 'otp_locked',
          phoneMasked,
          phoneHash,
          ip,
          reason: 'Locked after maximum failed OTP verification attempts',
        })
        await checkAndRecordAuthSpike(ip)
        throw new AppError(
          'Too many incorrect OTP attempts. Locked for 15 minutes.',
          429,
          'OTP_LOCKED',
        )
      }

      await logAuthEvent({
        event: 'otp_verify_failed',
        phoneMasked,
        phoneHash,
        ip,
        reason: msg91Result.reason || 'invalid',
      })
      await checkAndRecordAuthSpike(ip)

      if (msg91Result.reason === 'expired') {
        throw new AppError(
          'Your OTP has expired. Please request a new OTP.',
          400,
          'OTP_EXPIRED',
        )
      }
      if (msg91Result.reason === 'already_verified') {
        await OtpChallengeModel.updateOne(
          { phoneHash, $or: [{ consumedAt: null }, { consumedAt: { $exists: false } }] },
          { $set: { consumedAt: new Date() } },
        )
        throw new AppError(
          'This OTP has already been used. Please request a fresh OTP.',
          401,
          'OTP_ALREADY_USED',
        )
      }

      const remaining = Math.max(0, OTP_MAX_VERIFY_ATTEMPTS - (claimed.attempts ?? 0))
      throw new AppError(
        remaining > 0
          ? `Incorrect OTP. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`
          : 'Incorrect OTP.',
        401,
        'OTP_INVALID',
      )
    }

    // Single-use enforcement across concurrent requests
    const consumed = await OtpChallengeModel.findOneAndUpdate(
      {
        phoneHash,
        $or: [{ consumedAt: null }, { consumedAt: { $exists: false } }],
      },
      { $set: { consumedAt: new Date() } },
      { new: true },
    ).lean()

    if (!consumed) {
      throw new AppError(
        'This OTP has already been used. Please request a fresh OTP.',
        401,
        'OTP_ALREADY_USED',
      )
    }

    await logAuthEvent({
      event: 'otp_verified',
      phoneMasked,
      phoneHash,
      ip,
      metadata: { purpose: claimed.purpose || 'login' },
    })

    return {
      ok: true,
      phone: e164Phone,
      challengeId: claimed.challengeId || '',
      purpose: (claimed.purpose as OtpChallengePurpose) || 'login',
      ...(claimed.pendingLinkId ? { pendingLinkId: claimed.pendingLinkId } : {}),
    }
  }
}

export function getOtpProvider(): OtpProvider {
  return new Msg91OtpProvider()
}
