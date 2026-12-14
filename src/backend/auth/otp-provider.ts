import 'server-only'
import { distributedRateLimit } from '@/backend/security/rate-limit'

export type OtpProviderId = 'firebase' | 'indian-sms-fallback'

export const OTP_RESEND_COOLDOWN_SECONDS = 60
export const OTP_MAX_VERIFY_ATTEMPTS = 5
export const OTP_TTL_SECONDS = 300

export type OtpPreflightResult = {
  provider: OtpProviderId
  allowed: boolean
  retryAfterSeconds: number
  cooldownSeconds: number
  reason?: string
}

export interface OtpProviderAdapter {
  readonly id: OtpProviderId
  preflightSend(phone: string, ip: string): Promise<OtpPreflightResult>
}

export function getActiveOtpProviderId(): OtpProviderId {
  const configured = process.env.OTP_PROVIDER?.trim().toLowerCase()
  if (configured === 'indian-sms-fallback') {
    return 'indian-sms-fallback'
  }
  return 'firebase'
}

export function normalizeIndianPhoneDigits(raw: string): string | null {
  const clean = raw.replace(/\D/g, '').slice(-10)
  return /^[6-9]\d{9}$/.test(clean) ? clean : null
}

/**
 * Verifies Cloudflare Turnstile token when Turnstile is explicitly enabled for
 * external SMS OTP providers. Firebase Phone Auth preserves its own native
 * reCAPTCHA/Play Integrity verification flow and does not bypass it here.
 */
export async function verifyTurnstileIfRequired(
  token: string | undefined,
  remoteIp: string,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim()
  const required = process.env.TURNSTILE_REQUIRED === 'true'
  if (!secret) {
    return !required
  }
  if (!token?.trim()) {
    return !required
  }
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        secret,
        response: token.trim(),
        ...(remoteIp && remoteIp !== 'unknown' ? { remoteip: remoteIp } : {}),
      }),
    })
    const data = (await res.json().catch(() => null)) as { success?: boolean } | null
    return Boolean(data?.success)
  } catch {
    return false
  }
}

class FirebaseOtpAdapter implements OtpProviderAdapter {
  readonly id: OtpProviderId = 'firebase'

  async preflightSend(phone: string, ip: string): Promise<OtpPreflightResult> {
    const cleanPhone = normalizeIndianPhoneDigits(phone)
    if (!cleanPhone) {
      return {
        provider: this.id,
        allowed: false,
        retryAfterSeconds: 0,
        cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
        reason: 'Enter a valid 10-digit Indian mobile number.',
      }
    }

    const [cooldownRl, phoneHourlyRl, ipRl] = await Promise.all([
      distributedRateLimit(
        `otp_cooldown_${cleanPhone}`,
        1,
        OTP_RESEND_COOLDOWN_SECONDS * 1000,
      ),
      distributedRateLimit(`otp_phone_hr_${cleanPhone}`, 5, 60 * 60 * 1000),
      distributedRateLimit(`otp_ip_${ip}`, 15, 15 * 60 * 1000),
    ])

    if (!cooldownRl.allowed) {
      return {
        provider: this.id,
        allowed: false,
        retryAfterSeconds: cooldownRl.remainingSeconds,
        cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
        reason: `Please wait ${cooldownRl.remainingSeconds}s before requesting another OTP.`,
      }
    }
    if (!phoneHourlyRl.allowed || !ipRl.allowed) {
      const wait = Math.max(phoneHourlyRl.remainingSeconds, ipRl.remainingSeconds)
      return {
        provider: this.id,
        allowed: false,
        retryAfterSeconds: wait,
        cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
        reason: 'Too many OTP requests. Please wait before trying again.',
      }
    }

    return {
      provider: this.id,
      allowed: true,
      retryAfterSeconds: 0,
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
    }
  }
}

export function getOtpProviderAdapter(): OtpProviderAdapter {
  // Future 2Factor/MSG91 provider plugs in here behind the same interface without
  // modifying customer account schemas, sessions, or checkout flows.
  return new FirebaseOtpAdapter()
}
