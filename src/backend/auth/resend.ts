import { getResendConfig, isResendEnabled } from '@/backend/config/env'
import { maskEmailAddress } from '@/backend/auth/auth-audit'
import { AppError } from '@/backend/http/api-response'

const RESEND_API_URL = 'https://api.resend.com/emails'
const REQUEST_TIMEOUT_MS = 8000

export type EmailOtpPurpose = 'signup' | 'reset'

function buildEmailContent(params: {
  otp: string
  purpose: EmailOtpPurpose
  expiryMinutes: number
}): { subject: string; html: string; text: string } {
  const isReset = params.purpose === 'reset'
  const title = isReset
    ? 'Reset your Bloom Blossom password'
    : 'Verify your email for Bloom Blossom'
  const subtitle = isReset
    ? 'Use the 6-digit security code below to set a new password for your Bloom Blossom account.'
    : 'Use the 6-digit verification code below to finish creating your Bloom Blossom account.'

  const subject = isReset
    ? `${params.otp} is your Bloom Blossom password reset code`
    : `${params.otp} is your Bloom Blossom verification code`

  const text = `${title}\n\n${subtitle}\n\nCode: ${params.otp}\nValid for ${params.expiryMinutes} minutes.\n\nIf you did not request this code, you can safely ignore this email.`

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#faf7f8;font-family:Arial,Helvetica,sans-serif;color:#1c1917;">
    <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e7e5e4;padding:28px;">
      <p style="margin:0 0 8px;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#6d3b5c;font-weight:700;">Bloom Blossom</p>
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#1c1917;">${title}</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#57534e;">${subtitle}</p>
      <div style="background:#fdf2f6;border:1px solid #f2d7e3;padding:16px;text-align:center;margin:0 0 20px;">
        <span style="font-size:28px;font-weight:700;letter-spacing:8px;color:#1c1917;">${params.otp}</span>
      </div>
      <p style="margin:0 0 8px;font-size:12px;color:#78716c;">This code expires in ${params.expiryMinutes} minutes and can only be used once.</p>
      <p style="margin:0;font-size:12px;color:#78716c;">If you did not request this email, please ignore it.</p>
    </div>
  </body>
</html>`

  return { subject, html, text }
}

/**
 * Sends a 6-digit OTP email through Resend REST API (server-side only).
 * Retries once on 5xx / network errors, never retries 4xx, and never logs OTP or API keys.
 */
export async function sendResendOtpEmail(params: {
  toEmail: string
  otp: string
  purpose: EmailOtpPurpose
  expiryMinutes?: number
  fetchImpl?: typeof fetch
}): Promise<{ id: string }> {
  if (!isResendEnabled()) {
    throw new AppError(
      'Email verification service is temporarily unavailable. Please sign in with Google or Mobile OTP.',
      503,
      'EMAIL_OTP_NOT_CONFIGURED',
    )
  }

  const cfg = getResendConfig()
  const expiryMinutes = params.expiryMinutes ?? cfg.expiryMinutes
  const { subject, html, text } = buildEmailContent({
    otp: params.otp,
    purpose: params.purpose,
    expiryMinutes,
  })
  const fetchFn = params.fetchImpl ?? globalThis.fetch
  const maxAttempts = 2

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let res: Response
    try {
      res = await fetchFn(RESEND_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: cfg.fromEmail,
          to: [params.toEmail],
          subject,
          html,
          text,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch (err) {
      const errName = (err as Error)?.name || 'NetworkError'
      const isTimeout = errName === 'TimeoutError' || errName === 'AbortError'
      console.warn(
        `[resend] send attempt ${attempt} failed (${errName}) to ${maskEmailAddress(params.toEmail)}`,
      )
      // Do not auto-retry non-idempotent email sends after a timeout (provider may have queued it).
      if (isTimeout) {
        throw new AppError(
          'Email service timed out. Please check your inbox before retrying.',
          504,
          'EMAIL_TIMEOUT',
        )
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 250))
        continue
      }
      throw new AppError(
        'Could not reach email service right now. Please try again shortly.',
        503,
        'EMAIL_SEND_FAILED',
      )
    }

    const json = (await res.json().catch(() => null)) as {
      id?: string
      message?: string
      name?: string
    } | null

    if (res.ok && json?.id) {
      return { id: json.id }
    }

    if (res.status >= 500 && attempt < maxAttempts) {
      console.warn(`[resend] upstream ${res.status} for ${maskEmailAddress(params.toEmail)}; retrying`)
      await new Promise((r) => setTimeout(r, 250))
      continue
    }

    if (res.status === 429) {
      throw new AppError(
        'Too many email requests right now. Please wait a minute and retry.',
        429,
        'EMAIL_RATE_LIMITED',
      )
    }

    if (res.status >= 500) {
      throw new AppError(
        'Email service is temporarily unavailable. Please try again shortly.',
        503,
        'EMAIL_SEND_FAILED',
      )
    }

    console.warn(`[resend] rejected (${res.status}) for ${maskEmailAddress(params.toEmail)}`)
    throw new AppError(
      'Unable to send verification email right now. Please try again or use Mobile OTP / Google.',
      502,
      'EMAIL_PROVIDER_ERROR',
    )
  }

  throw new AppError('Unable to send verification email right now.', 503, 'EMAIL_SEND_FAILED')
}
