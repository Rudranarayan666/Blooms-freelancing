import 'server-only'
import { AppError } from '@/backend/http/api-response'

export function isTurnstileEnabled(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim())
}

/**
 * Verifies a Cloudflare Turnstile response token when CAPTCHA protection is enabled.
 * Fails closed if TURNSTILE_SECRET_KEY or TURNSTILE_REQUIRED=true requires verification.
 */
export async function verifyTurnstileToken(
  token: unknown,
  remoteIp: string,
): Promise<void> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim()
  const required = process.env.TURNSTILE_REQUIRED === 'true'

  if (!secret) {
    if (required) {
      throw new AppError(
        'Bot verification service is not configured.',
        503,
        'TURNSTILE_NOT_CONFIGURED',
      )
    }
    return
  }

  if (typeof token !== 'string' || !token.trim()) {
    throw new AppError(
      'Bot verification challenge failed. Please refresh and try again.',
      403,
      'BOT_VERIFICATION_REQUIRED',
    )
  }

  const form = new URLSearchParams()
  form.set('secret', secret)
  form.set('response', token.trim())
  if (remoteIp && remoteIp !== '127.0.0.1') {
    form.set('remoteip', remoteIp)
  }

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
    signal: AbortSignal.timeout(5000),
  })

  if (!res.ok) {
    throw new AppError(
      'Bot verification service unavailable. Please retry.',
      503,
      'BOT_VERIFICATION_UNAVAILABLE',
    )
  }

  const data = (await res.json().catch(() => null)) as { success?: boolean } | null
  if (!data?.success) {
    throw new AppError(
      'Bot verification failed. Please retry.',
      403,
      'BOT_VERIFICATION_FAILED',
    )
  }
}
