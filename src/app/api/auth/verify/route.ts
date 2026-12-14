import { NextResponse } from 'next/server'
import { verifyIdToken } from '@/backend/auth/firebase-admin'
import {
  createCustomerSession,
  reactivateCustomerSubject,
  revokeCustomerSubject,
} from '@/backend/auth/customer-auth'
import { hashTokenDigest } from '@/backend/security/hmac-token'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { readBoundedJson } from '@/backend/security/request-guards'
import { authVerifySchema, isAllowedOrigin } from '@/backend/validation/schemas'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { CartModel, OrderModel, RevokedTokenModel, UserModel, WishlistModel } from '@/backend/database/models'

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
    let tokenVersion = 1
    if (isDbEnabled()) {
      await connectToDatabase()

      // Prevent ID token replay within its validity window (except explicit local demo placeholder)
      const isDemoPlaceholder =
        process.env.NODE_ENV === 'development' &&
        process.env.ALLOW_DEMO_AUTH === 'true' &&
        user.uid === 'demo-user'
      if (!isDemoPlaceholder) {
        const replayKey = `fb:${hashTokenDigest(parsed.data.idToken)}`
        try {
          await RevokedTokenModel.create({
            jti: replayKey,
            expiresAt: new Date(Date.now() + 65 * 60 * 1000),
          })
        } catch (replayErr: unknown) {
          if ((replayErr as { code?: number } | null)?.code === 11000) {
            return NextResponse.json({ error: 'Token already used. Please request a fresh OTP.' }, { status: 401 })
          }
          throw replayErr
        }
      }

      const existingByUid = await UserModel.findOne({ uid: user.uid })
        .select('uid name phone isBlocked tokenVersion')
        .lean<{ uid: string; name?: string; phone?: string; isBlocked?: boolean; tokenVersion?: number }>()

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
        if (typeof existingByUid.tokenVersion === 'number') {
          tokenVersion = existingByUid.tokenVersion
        }
      } else if (user.phone) {
        const existingByPhone = await UserModel.findOne({ phone: user.phone })
          .select('uid name isBlocked tokenVersion')
          .lean<{ uid: string; name?: string; isBlocked?: boolean; tokenVersion?: number }>()

        if (existingByPhone) {
          if (existingByPhone.isBlocked) {
            return NextResponse.json({ error: 'Account is currently restricted.' }, { status: 403 })
          }
          const oldUid = existingByPhone.uid
          await Promise.all([
            UserModel.updateOne(
              { phone: user.phone },
              { $set: { uid: user.uid, lastLoginAt: new Date() }, $inc: { tokenVersion: 1 } },
            ),
            CartModel.updateOne({ uid: oldUid }, { $set: { uid: user.uid } }),
            WishlistModel.updateOne({ uid: oldUid }, { $set: { uid: user.uid } }),
            OrderModel.updateMany({ 'customer.uid': oldUid }, { $set: { 'customer.uid': user.uid } }),
            revokeCustomerSubject(oldUid, { deleted: true }),
          ])
          if (existingByPhone.name) profileName = existingByPhone.name
          tokenVersion = (existingByPhone.tokenVersion ?? 1) + 1
        } else {
          await UserModel.create({
            uid: user.uid,
            phone: user.phone,
            addresses: [],
            lastLoginAt: new Date(),
          })
          await reactivateCustomerSubject(user.uid)
        }
      } else {
        await UserModel.create({
          uid: user.uid,
          addresses: [],
          lastLoginAt: new Date(),
        })
        await reactivateCustomerSubject(user.uid)
      }
    }

    await createCustomerSession({
      uid: user.uid,
      phone: user.phone,
      ...(profileName ? { name: profileName } : {}),
      tokenVersion,
    })

    return NextResponse.json({
      success: true,
      needsOnboarding: !(profileName ?? '').trim(),
    })
  } catch (err) {
    console.error('[auth] verify route error:', err)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
