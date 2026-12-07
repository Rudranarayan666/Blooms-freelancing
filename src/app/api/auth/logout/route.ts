import { NextResponse } from 'next/server'
import { destroyCustomerSession } from '@/backend/auth/customer-auth'
import { isAllowedOrigin } from '@/backend/validation/schemas'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  await destroyCustomerSession()
  return NextResponse.json({ success: true })
}
