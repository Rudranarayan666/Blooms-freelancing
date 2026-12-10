import { NextResponse } from 'next/server'
import { verifyIdToken } from '@/backend/auth/firebase-admin'
import { createCustomerSession } from '@/backend/auth/customer-auth'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { readBoundedJson } from '@/backend/security/request-guards'
import { authVerifySchema, isAllowedOrigin } from '@/backend/validation/schemas'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { CartModel, OrderModel, UserModel, WishlistModel } from '@/backend/database/models'

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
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
    if (isDbEnabled()) {
      await connectToDatabase()
      const existingByUid = await UserModel.findOne({ uid: user.uid })
        .select('uid name phone isBlocked')
        .lean<{ uid: string; name?: string; phone?: string; isBlocked?: boolean }>()

      if (existingByUid) {
        if (existingByUid.isBlocked) {
          return NextResponse.json({ error: 'Account is currently restricted.' }, { status: 403 })
        }
        await UserModel.updateOne(
          { uid: user.uid },
          {
            $set: {
              ...(user.phone ? { phone: user.phone } : {}),
              lastLoginAt: new Date(),
            },
          },
        )
        if (existingByUid.name) profileName = existingByUid.name
      } else if (user.phone) {
        const existingByPhone = await UserModel.findOne({ phone: user.phone })
          .select('uid name isBlocked')
          .lean<{ uid: string; name?: string; isBlocked?: boolean }>()

        if (existingByPhone) {
          if (existingByPhone.isBlocked) {
            return NextResponse.json({ error: 'Account is currently restricted.' }, { status: 403 })
          }
          const oldUid = existingByPhone.uid
          await Promise.all([
            UserModel.updateOne(
              { phone: user.phone },
              { $set: { uid: user.uid, lastLoginAt: new Date() } },
            ),
            CartModel.updateOne({ uid: oldUid }, { $set: { uid: user.uid } }),
            WishlistModel.updateOne({ uid: oldUid }, { $set: { uid: user.uid } }),
            OrderModel.updateMany({ 'customer.uid': oldUid }, { $set: { 'customer.uid': user.uid } }),
          ])
          if (existingByPhone.name) profileName = existingByPhone.name
        } else {
          await UserModel.create({
            uid: user.uid,
            phone: user.phone,
            addresses: [],
            lastLoginAt: new Date(),
          })
        }
      } else {
        await UserModel.create({
          uid: user.uid,
          addresses: [],
          lastLoginAt: new Date(),
        })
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
