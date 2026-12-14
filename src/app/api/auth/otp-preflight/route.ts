import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { getClientIp } from '@/backend/security/rate-limit'
import { getOtpProviderAdapter, verifyTurnstileIfRequired } from '@/backend/auth/otp-provider'

export const dynamic = 'force-dynamic'

const preflightSchema = z.object({
  phone: z.string().trim().min(10).max(16),
  turnstileToken: z.string().trim().max(2048).optional(),
})

export async function POST(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const bodyResult = await readBoundedJson(req, 8 * 1024)
  if (!bodyResult.ok) {
    return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status })
  }

  const parsed = preflightSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Enter a valid 10-digit Indian mobile number.' },
      { status: 400 },
    )
  }

  const ip = getClientIp(req.headers)
  const turnstileOk = await verifyTurnstileIfRequired(parsed.data.turnstileToken, ip)
  if (!turnstileOk) {
    return NextResponse.json(
      { error: 'Human verification check failed. Please retry.' },
      { status: 400 },
    )
  }

  const adapter = getOtpProviderAdapter()
  const result = await adapter.preflightSend(parsed.data.phone, ip)
  if (!result.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: result.reason || 'Too many OTP attempts.',
        retryAfterSeconds: result.retryAfterSeconds,
        cooldownSeconds: result.cooldownSeconds,
      },
      { status: result.retryAfterSeconds > 0 ? 429 : 400 },
    )
  }

  return NextResponse.json({
    ok: true,
    provider: result.provider,
    cooldownSeconds: result.cooldownSeconds,
  })
}
