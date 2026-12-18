import { getMsg91Config } from '@/backend/config/env'
import { AppError } from '@/backend/http/api-response'

/**
 * Pure server-to-server MSG91 v5 OTP client (/api/v5/otp, /verify, /retry).
 * Standard server API is intentionally chosen over the browser Widget SDK so
 * zero MSG91 widget scripts/tokens run on the client and every SMS stays gated
 * behind backend Turnstile verification, rate limits, and monthly SMS caps.
 *
 * Security rules:
 * - Never log request URLs (which may include query parameters on MSG91 endpoints),
 *   OTP values, authkeys, or full phone numbers.
 * - Never treat HTTP 200 alone as success; require `body.type === 'success'`.
 */
const MSG91_BASE_URL = 'https://control.msg91.com/api/v5/otp'
const MSG91_TIMEOUT_MS = 8000

type Msg91ApiBody = {
  type?: string
  message?: string
  request_id?: string
}

export type Msg91SendResult = {
  requestId: string
}

export type Msg91VerifyResult = {
  verified: boolean
  reason?: 'expired' | 'invalid' | 'already_verified'
  message?: string
}

function getSafeAuthConfig() {
  const cfg = getMsg91Config()
  if (!cfg.authKey || !cfg.templateId || !cfg.senderId) {
    throw new AppError(
      'OTP verification service is not configured yet.',
      503,
      'OTP_PROVIDER_UNCONFIGURED',
    )
  }
  return cfg
}

function isTransientStatus(status: number): boolean {
  return status >= 500 && status <= 599
}

function isTransientFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false
  return err.name === 'AbortError' || err.name === 'TimeoutError' || err.name === 'TypeError'
}

async function fetchMsg91WithRetry(
  url: string,
  init: RequestInit,
  operation: string,
): Promise<{ status: number; body: Msg91ApiBody }> {
  let lastError: unknown
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(MSG91_TIMEOUT_MS),
      })

      const body = (await res.json().catch(() => ({}))) as Msg91ApiBody
      if (isTransientStatus(res.status) && attempt === 1) {
        await new Promise((r) => setTimeout(r, 250))
        continue
      }
      return { status: res.status, body }
    } catch (err) {
      lastError = err
      const isTimeout =
        err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')
      // Do not auto-retry non-idempotent send/retry SMS requests after a timeout.
      if (isTimeout && operation !== 'verify') {
        break
      }
      if (isTransientFetchError(err) && attempt === 1) {
        await new Promise((r) => setTimeout(r, 250))
        continue
      }
      break
    }
  }

  const msg = lastError instanceof Error ? lastError.name : 'NetworkError'
  // Intentionally logs only operation label and error name (never URL/OTP/authkey/phone)
  console.error(`[msg91] ${operation} request failed (${msg})`)
  throw new AppError(
    'Unable to reach SMS gateway right now. Please try again in a moment.',
    503,
    'OTP_GATEWAY_UNAVAILABLE',
  )
}

function classifyMsg91VerifyFailure(message: string | undefined): 'expired' | 'invalid' | 'already_verified' {
  const lower = (message || '').toLowerCase()
  if (lower.includes('expired')) return 'expired'
  if (lower.includes('already verified') || lower.includes('already')) return 'already_verified'
  return 'invalid'
}

/**
 * Calls MSG91 v5 Send OTP API. MSG91 generates and dispatches the 6-digit OTP;
 * our backend never generates or stores the OTP value.
 */
export async function sendMsg91Otp(mobile91: string): Promise<Msg91SendResult> {
  const cfg = getSafeAuthConfig()
  const params = new URLSearchParams({
    template_id: cfg.templateId,
    mobile: mobile91,
    otp_length: '6',
    otp_expiry: String(cfg.expiryMinutes),
  })

  const { status, body } = await fetchMsg91WithRetry(
    `${MSG91_BASE_URL}?${params.toString()}`,
    {
      method: 'POST',
      headers: {
        authkey: cfg.authKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sender: cfg.senderId }),
    },
    'send',
  )

  if (status >= 500) {
    throw new AppError('SMS gateway temporarily unavailable. Please retry.', 503, 'OTP_GATEWAY_UNAVAILABLE')
  }
  if (status === 429) {
    throw new AppError('Too many OTP requests. Please wait before trying again.', 429, 'RATE_LIMITED')
  }
  if (status < 200 || status >= 300 || body.type !== 'success') {
    console.error(`[msg91] send rejected (status=${status}, type=${body.type || 'unknown'})`)
    if (status === 401 || status === 403) {
      throw new AppError('OTP gateway authentication error.', 503, 'OTP_GATEWAY_UNAVAILABLE')
    }
    throw new AppError('Could not send OTP right now. Please try again.', 502, 'OTP_SEND_FAILED')
  }

  return { requestId: String(body.request_id || '') }
}

/**
 * Calls MSG91 v5 Verify OTP API. Never logs request URLs or OTP strings.
 */
export async function verifyMsg91Otp(mobile91: string, otp: string): Promise<Msg91VerifyResult> {
  const cfg = getSafeAuthConfig()
  const params = new URLSearchParams({
    mobile: mobile91,
    otp,
  })

  const { status, body } = await fetchMsg91WithRetry(
    `${MSG91_BASE_URL}/verify?${params.toString()}`,
    {
      method: 'POST',
      headers: {
        authkey: cfg.authKey,
      },
    },
    'verify',
  )

  if (status >= 500) {
    throw new AppError('OTP verification service unavailable. Please retry.', 503, 'OTP_GATEWAY_UNAVAILABLE')
  }

  if (status >= 200 && status < 300 && body.type === 'success') {
    return { verified: true }
  }

  const reason = classifyMsg91VerifyFailure(body.message)
  return {
    verified: false,
    reason,
    message:
      reason === 'expired'
        ? 'Your OTP has expired. Please request a new one.'
        : reason === 'already_verified'
          ? 'This OTP has already been used. Please request a new one.'
          : 'Invalid OTP. Please check the code and try again.',
  }
}

/**
 * Calls MSG91 v5 Retry OTP API (`text` or `voice`).
 * Paid voice calls are blocked unless MSG91_VOICE_FALLBACK_ENABLED=true.
 */
export async function retryMsg91Otp(
  mobile91: string,
  channel: 'text' | 'voice',
): Promise<Msg91SendResult> {
  const cfg = getSafeAuthConfig()
  if (channel === 'voice' && !cfg.voiceFallbackEnabled) {
    throw new AppError(
      'Voice OTP retry is currently disabled. Please retry via SMS.',
      403,
      'VOICE_OTP_DISABLED',
    )
  }

  const params = new URLSearchParams({
    mobile: mobile91,
    retrytype: channel,
  })

  const { status, body } = await fetchMsg91WithRetry(
    `${MSG91_BASE_URL}/retry?${params.toString()}`,
    {
      method: 'POST',
      headers: {
        authkey: cfg.authKey,
      },
    },
    `retry_${channel}`,
  )

  if (status >= 500) {
    throw new AppError('SMS gateway temporarily unavailable. Please retry.', 503, 'OTP_GATEWAY_UNAVAILABLE')
  }
  if (status === 429) {
    throw new AppError('Too many OTP requests. Please wait before trying again.', 429, 'RATE_LIMITED')
  }
  if (status < 200 || status >= 300 || body.type !== 'success') {
    console.error(`[msg91] retry rejected (status=${status}, channel=${channel})`)
    throw new AppError('Could not resend OTP right now. Please try again.', 502, 'OTP_RESEND_FAILED')
  }

  return { requestId: String(body.request_id || '') }
}
