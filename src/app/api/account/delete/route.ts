import { NextResponse } from 'next/server'
import { isDbEnabled } from '@/backend/config/env'
import { destroyCustomerSession, getCustomerSession } from '@/backend/auth/customer-auth'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin } from '@/backend/security/request-guards'
import { deleteCustomerAccountAndData } from '@/backend/orders/order-service'

async function handleDelete(req: Request) {
  try {
    if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!isDbEnabled()) {
      return NextResponse.json(
        { error: 'Database is not configured right now.' },
        { status: 503 },
      )
    }

    const ip = getClientIp(req.headers)
    const rl = await distributedRateLimit(`account_delete_${session.uid}_${ip}`, 3, 60 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait before trying again.' },
        { status: 429 },
      )
    }

    const result = await deleteCustomerAccountAndData(session.uid, session.phone)
    await destroyCustomerSession()

    return NextResponse.json({ ok: true, ...result })
  } catch (err) {
    console.error('[account/delete] error:', err)
    return NextResponse.json({ error: 'Failed to delete account data' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  return handleDelete(req)
}

export async function DELETE(req: Request) {
  return handleDelete(req)
}
