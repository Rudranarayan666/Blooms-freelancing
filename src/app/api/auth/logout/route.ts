import { NextResponse } from 'next/server'
import { destroyCustomerSession } from '@/lib/customer-auth'
import { isAllowedOrigin } from '@/lib/validation'

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  await destroyCustomerSession()
  return NextResponse.json({ success: true })
}
