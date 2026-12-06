import { NextResponse } from 'next/server'
import { isDbEnabled } from '@/config/env'
import { getCustomerSession } from '@/server/auth/customer-auth'
import { getClientIp, rateLimit } from '@/server/security/rate-limit'
import {
  customerProfileUpdateSchema,
  isAllowedOrigin,
} from '@/server/validation/schemas'
import { updateCustomerProfileAndAddresses } from '@/server/services/order-service'

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!isDbEnabled()) {
      return NextResponse.json(
        { error: 'Profile database is not configured right now.' },
        { status: 503 },
      )
    }

    const ip = getClientIp(req.headers)
    if (!rateLimit(`profile_${session.uid}_${ip}`, 20, 5 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429 })
    }

    const rawBody = await req.json().catch(() => null)
    const parsed = customerProfileUpdateSchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid profile data' },
        { status: 400 },
      )
    }

    await updateCustomerProfileAndAddresses(
      session.uid,
      session.phone,
      parsed.data.name,
      parsed.data.addresses,
    )

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[account/profile] error:', err)
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
  }
}
