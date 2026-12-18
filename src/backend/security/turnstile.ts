import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { RevokedTokenModel } from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'
import { hashTokenDigest } from '@/backend/security/hmac-token'

const seenMemoryTurnstileTokens = new Map<string, number>()

export function isTurnstileEnabled(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim())
}

function getConfiguredHostnames(override?: string[]): string[] {
  if (override && override.length > 0) {
    return override.map((h) => h.trim().toLowerCase()).filter(Boolean)
  }
  const csv = process.env.TURNSTILE_EXPECTED_HOSTNAMES?.trim() || ''
  return csv
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)
}

async function consumeTurnstileTokenOnce(token: string): Promise<void> {
  const replayKey = `ts:${hashTokenDigest(token)}`
  const now = Date.now()
  const expiresAt = new Date(now + 10 * 60 * 1000)

  if (isDbEnabled()) {
    await connectToDatabase()
    try {
      await RevokedTokenModel.create({ jti: replayKey, expiresAt })
      return
    } catch (err: unknown) {
      if ((err as { code?: number } | null)?.code === 11000) {
        throw new AppError(
          'Bot verification token has already been used. Please retry.',
          403,
          'BOT_VERIFICATION_REPLAYED',
        )
      }
      throw err
    }
  }

  for (const [k, exp] of seenMemoryTurnstileTokens) {
    if (exp <= now) seenMemoryTurnstileTokens.delete(k)
  }
  if (seenMemoryTurnstileTokens.has(replayKey)) {
    throw new AppError(
      'Bot verification token has already been used. Please retry.',
      403,
      'BOT_VERIFICATION_REPLAYED',
    )
  }
  seenMemoryTurnstileTokens.set(replayKey, expiresAt.getTime())
}

/**
 * Verifies a Cloudflare Turnstile response token when CAPTCHA protection is enabled.
 * Validates hostname & action when configured and prevents token replay.
 */
export async function verifyTurnstileToken(
  token: unknown,
  remoteIp: string,
  options?: { expectedHostnames?: string[]; expectedAction?: string },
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

  if (typeof token !== 'string' || !token.trim() || token.trim().length > 2048) {
    throw new AppError(
      'Bot verification challenge failed. Please refresh and try again.',
      403,
      'BOT_VERIFICATION_REQUIRED',
    )
  }

  const trimmed = token.trim()

  const form = new URLSearchParams()
  form.set('secret', secret)
  form.set('response', trimmed)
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

  const data = (await res.json().catch(() => null)) as {
    success?: boolean
    hostname?: string
    action?: string
  } | null
  if (!data?.success) {
    throw new AppError(
      'Bot verification failed. Please retry.',
      403,
      'BOT_VERIFICATION_FAILED',
    )
  }

  const expectedHostnames = getConfiguredHostnames(options?.expectedHostnames)
  if (expectedHostnames.length > 0) {
    const respHost = (data.hostname || '').trim().toLowerCase()
    if (!respHost || !expectedHostnames.includes(respHost)) {
      throw new AppError(
        'Bot verification failed hostname validation.',
        403,
        'BOT_VERIFICATION_FAILED',
      )
    }
  }

  const expectedAction =
    options?.expectedAction?.trim() || process.env.TURNSTILE_EXPECTED_ACTION?.trim() || ''
  if (expectedAction) {
    const respAction = (data.action || '').trim()
    if (!respAction || respAction !== expectedAction) {
      throw new AppError(
        'Bot verification failed action validation.',
        403,
        'BOT_VERIFICATION_FAILED',
      )
    }
  }

  // Consume Turnstile token only after successful Siteverify validation so it cannot be replayed
  await consumeTurnstileTokenOnce(trimmed)
}
