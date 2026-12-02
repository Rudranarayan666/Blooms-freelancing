import { NextResponse } from 'next/server'
import { verifyIdToken } from '@/server/integrations/firebase-admin'
import { createCustomerSession } from '@/server/auth/customer-auth'
import { getClientIp, rateLimit } from '@/server/security/rate-limit'
import { authVerifySchema, isAllowedOrigin } from '@/server/validation/schemas'

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const ip = getClientIp(req.headers)
    if (!rateLimit(`auth_verify_${ip}`, 15, 5 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 })
    }

    const body = await req.json().catch(() => null)
    const parsed = authVerifySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Missing or invalid token' }, { status: 400 })
    }

    const user = await verifyIdToken(parsed.data.idToken)
    if (!user) return NextResponse.json({ error: 'Invalid token' }, { status: 401 })

    await createCustomerSession({ uid: user.uid, phone: user.phone })

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[auth] verify route error:', err)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
