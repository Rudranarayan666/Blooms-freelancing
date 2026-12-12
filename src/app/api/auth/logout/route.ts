import { NextResponse } from 'next/server'
import { destroyCustomerSession } from '@/backend/auth/customer-auth'
import { isAllowedOrigin } from '@/backend/security/request-guards'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`auth_logout_${ip}`, 30, 5 * 60 * 1000)
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }
  await destroyCustomerSession()
  return NextResponse.json({ success: true })
}
