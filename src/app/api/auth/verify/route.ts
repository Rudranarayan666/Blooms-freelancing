import { NextResponse } from 'next/server'
import { verifyIdToken } from '@/backend/auth/firebase-admin'
import { createCustomerSession } from '@/backend/auth/customer-auth'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { readBoundedJson } from '@/backend/security/request-guards'
import { authVerifySchema, isAllowedOrigin } from '@/backend/validation/schemas'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { UserModel } from '@/backend/database/models'

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const ip = getClientIp(req.headers)
    const rl = await distributedRateLimit(`auth_verify_${ip}`, 15, 5 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again later.' },
        { status: 429 },
      )
    }

    const bodyResult = await readBoundedJson(req, 16 * 1024)
    if (!bodyResult.ok) {
      return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status })
    }

    const parsed = authVerifySchema.safeParse(bodyResult.data)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Missing or invalid token' }, { status: 400 })
    }

    const user = await verifyIdToken(parsed.data.idToken)
    if (!user) return NextResponse.json({ error: 'Invalid token' }, { status: 401 })

    let profileName: string | undefined
    if (isDbEnabled() && user.phone) {
      try {
        await connectToDatabase()
        const doc = await UserModel.findOneAndUpdate(
          { uid: user.uid },
          {
            $set: { phone: user.phone },
            $setOnInsert: { uid: user.uid, addresses: [] },
          },
          { upsert: true, returnDocument: 'after' },
        )
          .select('name')
          .lean<{ name?: string }>()
        if (doc?.name) profileName = doc.name
      } catch (dbErr) {
        console.warn('[auth] non-fatal UserModel upsert error:', dbErr)
      }
    }

    await createCustomerSession({
      uid: user.uid,
      phone: user.phone,
      ...(profileName ? { name: profileName } : {}),
    })

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('[auth] verify route error:', err)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
