import { NextResponse } from 'next/server'
import { destroyCustomerSession } from '@/server/auth/customer-auth'
import { isAllowedOrigin } from '@/server/validation/schemas'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  await destroyCustomerSession()
  return NextResponse.json({ success: true })
}
