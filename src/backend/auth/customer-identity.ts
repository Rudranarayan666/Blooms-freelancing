import { randomUUID } from 'crypto'
import mongoose from 'mongoose'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { CartModel, UserModel, WishlistModel } from '@/backend/database/models'
import { withOptionalTransaction } from '@/backend/catalog/inventory-service'
import {
  getCandidatePhoneKeys,
  maskIndianPhone,
} from '@/backend/auth/otp-provider'
import {
  consumePendingGoogleLinkToken,
  type PendingGoogleLinkClaims,
} from '@/backend/auth/google-oidc'
import { logAuthEvent, maskEmailAddress } from '@/backend/auth/auth-audit'
import { AppError } from '@/backend/http/api-response'

export type ResolvedCustomerIdentity = {
  uid: string
  phone: string
  name: string
  firstName: string
  email: string
  phoneVerified: boolean
  isProfileComplete: boolean
  sessionVersion: number
  isNewUser: boolean
  googleLinked: boolean
}

type RawAuthUser = {
  uid: string
  phone?: string
  phoneKey?: string
  phoneKeyVersion?: number
  phoneVerified?: boolean
  googleSub?: string
  googleEmail?: string
  authEmail?: string
  emailVerified?: boolean
  passwordHash?: string
  passwordUpdatedAt?: Date
  name?: string
  firstName?: string
  email?: string
  addresses?: unknown[]
  isBlocked?: boolean
  status?: string
  isProfileComplete?: boolean
  sessionVersion?: number
  tokenVersion?: number
}

function isUserBlocked(u: Pick<RawAuthUser, 'isBlocked' | 'status'>): boolean {
  return Boolean(u.isBlocked || u.status === 'blocked' || u.status === 'deleted')
}

function computeProfileComplete(u: Pick<RawAuthUser, 'isProfileComplete' | 'firstName' | 'name'>): boolean {
  return Boolean(u.isProfileComplete || (u.firstName || u.name || '').trim())
}

function resolveUserFields(u: RawAuthUser, e164Phone: string) {
  const name = (u.name || '').trim()
  const firstName = (u.firstName || (name ? name.split(/\s+/)[0] : '')).trim()
  const email = (u.email || u.googleEmail || u.authEmail || '').trim()
  const sessionVersion = u.sessionVersion ?? u.tokenVersion ?? 1
  const resolvedPhone = u.phone || e164Phone
  return {
    uid: u.uid,
    phone: resolvedPhone,
    name,
    firstName,
    email,
    phoneVerified: Boolean(u.phoneVerified && resolvedPhone),
    isProfileComplete: computeProfileComplete(u),
    sessionVersion,
  }
}

async function findExistingUserByPhoneOrKey(
  e164Phone: string,
  allPhoneKeys: string[],
  session?: Parameters<typeof UserModel.findOne>[1] extends unknown ? unknown : never,
): Promise<RawAuthUser | null> {
  const digits = e164Phone.slice(3)
  const qByKey = UserModel.findOne(
    { phoneKey: { $in: allPhoneKeys } },
    undefined,
    session ? { session: session as never } : undefined,
  ).select(
    'uid phone phoneKey phoneKeyVersion phoneVerified googleSub googleEmail authEmail emailVerified name firstName email isBlocked status isProfileComplete sessionVersion tokenVersion',
  )
  const byKey = await qByKey.lean<RawAuthUser | null>()
  if (byKey) return byKey

  const qByPhone = UserModel.findOne(
    { phone: { $in: [e164Phone, digits, `91${digits}`] } },
    undefined,
    session ? { session: session as never } : undefined,
  ).select(
    'uid phone phoneKey phoneKeyVersion phoneVerified googleSub googleEmail authEmail emailVerified name firstName email isBlocked status isProfileComplete sessionVersion tokenVersion',
  )
  return qByPhone.lean<RawAuthUser | null>()
}

/**
 * Resolves customer identity for Returning Google Users (Flow C).
 * Requires an existing `googleSub` link AND `phoneVerified === true`.
 * Never auto-links by email alone.
 */
export async function resolveReturningGoogleUser(params: {
  googleSub: string
  googleEmail: string
  ip?: string
}): Promise<{ linked: false } | { linked: true; user: ResolvedCustomerIdentity }> {
  await connectToDatabase()
  const doc = await UserModel.findOne({ googleSub: params.googleSub })
    .select(
      'uid phone phoneVerified googleSub googleEmail name firstName email isBlocked status isProfileComplete sessionVersion tokenVersion',
    )
    .lean<RawAuthUser | null>()

  if (!doc) {
    return { linked: false }
  }

  if (isUserBlocked(doc)) {
    await logAuthEvent({
      event: 'blocked_login_attempt',
      uid: doc.uid,
      emailMasked: maskEmailAddress(params.googleEmail),
      ip: params.ip,
      reason: 'Blocked customer attempted Google sign-in',
    })
    throw new AppError('Account is currently restricted.', 403, 'ACCOUNT_BLOCKED')
  }

  if (!doc.phoneVerified || !doc.phone) {
    // Safety invariant: never issue customer session without a verified phone number
    return { linked: false }
  }

  await UserModel.updateOne(
    { uid: doc.uid },
    {
      $set: {
        googleEmail: params.googleEmail,
        lastLoginAt: new Date(),
      },
    },
  )

  const fields = resolveUserFields(doc, doc.phone)
  return {
    linked: true,
    user: {
      ...fields,
      phoneVerified: true,
      isNewUser: false,
      googleLinked: true,
    },
  }
}

/**
 * Resolves or creates a customer identity directly on Google Sign-In.
 * - Returning Google users (with or without a verified phone) sign in immediately.
 * - First-time Google users get a permanent account with `phoneVerified: false`,
 *   deferring one-time mobile OTP verification until checkout or account verification.
 * - Never auto-links a Google login to an existing phone account by email address alone.
 */
export async function resolveGoogleSignInIdentity(params: {
  googleSub: string
  googleEmail: string
  googleName?: string
  ip?: string
}): Promise<ResolvedCustomerIdentity> {
  await connectToDatabase()
  const cleanEmail = params.googleEmail.trim().toLowerCase()
  const cleanName = (params.googleName || '').trim().slice(0, 100)
  const cleanFirst = cleanName ? cleanName.split(/\s+/)[0] || '' : ''
  const cleanLast = cleanName ? cleanName.split(/\s+/).slice(1).join(' ') : ''

  const findBySub = () =>
    UserModel.findOne({ googleSub: params.googleSub })
      .select(
        'uid phone phoneVerified googleSub googleEmail name firstName email isBlocked status isProfileComplete sessionVersion tokenVersion',
      )
      .lean<RawAuthUser | null>()

  const existing = await findBySub()
  if (existing) {
    if (isUserBlocked(existing)) {
      await logAuthEvent({
        event: 'blocked_login_attempt',
        uid: existing.uid,
        emailMasked: maskEmailAddress(cleanEmail),
        ip: params.ip,
        reason: 'Blocked customer attempted Google sign-in',
      })
      throw new AppError('Account is currently restricted.', 403, 'ACCOUNT_BLOCKED')
    }

    const backfillName = !existing.name && cleanName
    const nextProfileComplete =
      typeof existing.isProfileComplete === 'boolean'
        ? existing.isProfileComplete || Boolean(backfillName)
        : Boolean(existing.firstName || existing.name || cleanFirst)

    await UserModel.updateOne(
      { uid: existing.uid },
      {
        $set: {
          googleEmail: cleanEmail,
          lastLoginAt: new Date(),
          ...(!existing.email && cleanEmail ? { email: cleanEmail } : {}),
          ...(backfillName
            ? { name: cleanName, firstName: cleanFirst, lastName: cleanLast }
            : {}),
          isProfileComplete: nextProfileComplete,
        },
      },
    )

    const mergedDoc: RawAuthUser = {
      ...existing,
      googleEmail: cleanEmail,
      email: existing.email || cleanEmail,
      ...(backfillName ? { name: cleanName, firstName: cleanFirst } : {}),
      isProfileComplete: nextProfileComplete,
    }
    const fields = resolveUserFields(mergedDoc, mergedDoc.phone || '')
    return {
      ...fields,
      phone: mergedDoc.phone || '',
      email: mergedDoc.email || cleanEmail,
      phoneVerified: Boolean(mergedDoc.phoneVerified && mergedDoc.phone),
      isNewUser: false,
      googleLinked: true,
    }
  }

  const uid = `usr_${randomUUID()}`
  const isProfileComplete = Boolean(cleanFirst)
  try {
    await UserModel.create({
      uid,
      phoneVerified: false,
      googleSub: params.googleSub,
      googleEmail: cleanEmail,
      email: cleanEmail,
      name: cleanName,
      firstName: cleanFirst,
      lastName: cleanLast,
      addresses: [],
      isProfileComplete,
      status: 'active',
      sessionVersion: 1,
      tokenVersion: 1,
      lastLoginAt: new Date(),
    })
  } catch (err: unknown) {
    if ((err as { code?: number } | null)?.code === 11000) {
      const winner = await findBySub()
      if (winner) {
        if (isUserBlocked(winner)) {
          throw new AppError('Account is currently restricted.', 403, 'ACCOUNT_BLOCKED')
        }
        const fields = resolveUserFields(winner, winner.phone || '')
        return {
          ...fields,
          phone: winner.phone || '',
          email: winner.email || cleanEmail,
          phoneVerified: Boolean(winner.phoneVerified && winner.phone),
          isNewUser: false,
          googleLinked: true,
        }
      }
    }
    throw err
  }

  await logAuthEvent({
    event: 'google_linked',
    uid,
    emailMasked: maskEmailAddress(cleanEmail),
    ip: params.ip,
    metadata: { mode: 'google-first-signup' },
  })

  return {
    uid,
    phone: '',
    name: cleanName,
    firstName: cleanFirst,
    email: cleanEmail,
    phoneVerified: false,
    isProfileComplete,
    sessionVersion: 1,
    isNewUser: true,
    googleLinked: true,
  }
}

/**
 * Atomically resolves/creates a customer account after verified MSG91 phone OTP.
 * Supports:
 * - Already signed-in customer verifying mobile for the first time (including canonical merge if needed)
 * - Already signed-in verified customer changing their mobile number (enforcing uniqueness)
 * - Pending Google link token flow
 * - Standard Phone OTP login / signup (Flows A & B)
 */
export async function resolveVerifiedPhoneIdentity(params: {
  e164Phone: string
  pendingGoogleLink?: PendingGoogleLinkClaims | null
  signedInUid?: string | null
  ip?: string
}): Promise<ResolvedCustomerIdentity> {
  await connectToDatabase()
  const { e164Phone, pendingGoogleLink, signedInUid, ip } = params
  const { currentKey, allKeys, currentVersion } = getCandidatePhoneKeys(e164Phone)
  const phoneMasked = maskIndianPhone(e164Phone)

  return withOptionalTransaction(async (session) => {
    const existingPhoneUser = await findExistingUserByPhoneOrKey(e164Phone, allKeys, session)

    if (existingPhoneUser && isUserBlocked(existingPhoneUser)) {
      await logAuthEvent({
        event: 'blocked_login_attempt',
        uid: existingPhoneUser.uid,
        phoneMasked,
        phoneHash: currentKey,
        ip,
        reason: 'Blocked customer attempted OTP sign-in',
      })
      throw new AppError('Account is currently restricted.', 403, 'ACCOUNT_BLOCKED')
    }

    if (signedInUid && !pendingGoogleLink) {
      const signedInUser = await UserModel.findOne(
        { uid: signedInUid },
        undefined,
        session ? { session: session as never } : undefined,
      )
        .select(
          '+passwordHash uid phone phoneKey phoneVerified googleSub googleEmail authEmail emailVerified passwordUpdatedAt name firstName email addresses isBlocked status isProfileComplete sessionVersion tokenVersion',
        )
        .lean<RawAuthUser | null>()

      if (signedInUser) {
        if (isUserBlocked(signedInUser)) {
          await logAuthEvent({
            event: 'blocked_login_attempt',
            uid: signedInUser.uid,
            phoneMasked,
            phoneHash: currentKey,
            ip,
            reason: 'Blocked customer attempted phone verification',
          })
          throw new AppError('Account is currently restricted.', 403, 'ACCOUNT_BLOCKED')
        }

        // Verified customer changing mobile number -> block if another UID already owns this phone
        if (signedInUser.phoneVerified && signedInUser.phone) {
          if (existingPhoneUser && existingPhoneUser.uid !== signedInUser.uid) {
            await logAuthEvent({
              event: 'google_link_conflict',
              uid: signedInUser.uid,
              phoneMasked,
              phoneHash: currentKey,
              ip,
              reason: 'Customer attempted to change phone to a number owned by another account',
            })
            throw new AppError(
              'This mobile number is already registered to another account.',
              409,
              'PHONE_IN_USE',
            )
          }

          const nextComplete = computeProfileComplete(signedInUser)
          const nextSessionVersion = Math.max(
            Number(signedInUser.sessionVersion ?? 1),
            Number(signedInUser.tokenVersion ?? 1),
          ) + 1
          await UserModel.updateOne(
            { uid: signedInUser.uid },
            {
              $set: {
                phone: e164Phone,
                phoneKey: currentKey,
                phoneKeyVersion: currentVersion,
                phoneVerified: true,
                status: 'active',
                isProfileComplete: nextComplete,
                sessionVersion: nextSessionVersion,
                tokenVersion: nextSessionVersion,
                lastLoginAt: new Date(),
              },
            },
            session ? { session: session as never } : undefined,
          )

          await logAuthEvent({
            event: 'otp_verified',
            uid: signedInUser.uid,
            phoneMasked,
            phoneHash: currentKey,
            ip,
            metadata: { mode: 'phone-changed' },
          })

          return {
            ...resolveUserFields({ ...signedInUser, phone: e164Phone, phoneVerified: true }, e164Phone),
            sessionVersion: nextSessionVersion,
            phoneVerified: true,
            isProfileComplete: nextComplete,
            isNewUser: false,
            googleLinked: Boolean(signedInUser.googleSub),
          }
        }

        // Unverified Google-first customer verifying their mobile number for the first time
        if (existingPhoneUser && existingPhoneUser.uid !== signedInUser.uid) {
          if (
            signedInUser.googleSub &&
            existingPhoneUser.googleSub &&
            existingPhoneUser.googleSub !== signedInUser.googleSub
          ) {
            await logAuthEvent({
              event: 'google_link_conflict',
              uid: existingPhoneUser.uid,
              phoneMasked,
              emailMasked: maskEmailAddress(signedInUser.googleEmail || signedInUser.email),
              phoneHash: currentKey,
              ip,
              reason: 'Existing phone user is already linked to a different Google account',
            })
            throw new AppError(
              'This mobile number is already linked to another Google account. Please sign in directly with Mobile OTP.',
              409,
              'GOOGLE_LINK_CONFLICT',
            )
          }

          if (
            signedInUser.authEmail &&
            existingPhoneUser.authEmail &&
            existingPhoneUser.authEmail !== signedInUser.authEmail
          ) {
            throw new AppError(
              'This mobile number is already linked to a different email login account. Please sign in directly with Mobile OTP.',
              409,
              'EMAIL_LINK_CONFLICT',
            )
          }

          // Clear unique credentials from the temporary shell BEFORE attaching them to the canonical phone user
          await UserModel.updateOne(
            { uid: signedInUser.uid, phoneVerified: { $ne: true } },
            {
              $unset: { googleSub: '', authEmail: '', passwordHash: '' },
              $set: { status: 'deleted' },
            },
            session ? { session: session as never } : undefined,
          )

          const mergedComplete =
            computeProfileComplete(existingPhoneUser) || computeProfileComplete(signedInUser)

          const mergeFilter: Record<string, unknown> = { uid: existingPhoneUser.uid }
          if (signedInUser.googleSub) {
            mergeFilter.$or = [
              { googleSub: null },
              { googleSub: { $exists: false } },
              { googleSub: signedInUser.googleSub },
            ]
          }
          if (signedInUser.authEmail && !existingPhoneUser.authEmail) {
            mergeFilter.$and = [
              {
                $or: [
                  { authEmail: null },
                  { authEmail: { $exists: false } },
                  { authEmail: signedInUser.authEmail },
                ],
              },
            ]
          }

          const updated = await UserModel.findOneAndUpdate(
            mergeFilter,
            {
              $set: {
                phone: e164Phone,
                phoneKey: currentKey,
                phoneKeyVersion: currentVersion,
                phoneVerified: true,
                status: 'active',
                lastLoginAt: new Date(),
                isProfileComplete: mergedComplete,
                ...(signedInUser.googleSub ? { googleSub: signedInUser.googleSub } : {}),
                ...(signedInUser.googleEmail ? { googleEmail: signedInUser.googleEmail } : {}),
                ...(signedInUser.authEmail && !existingPhoneUser.authEmail
                  ? {
                      authEmail: signedInUser.authEmail,
                      emailVerified: Boolean(signedInUser.emailVerified),
                      ...(signedInUser.passwordHash ? { passwordHash: signedInUser.passwordHash } : {}),
                      ...(signedInUser.passwordUpdatedAt
                        ? { passwordUpdatedAt: signedInUser.passwordUpdatedAt }
                        : {}),
                    }
                  : {}),
                ...(!existingPhoneUser.email &&
                (signedInUser.email || signedInUser.googleEmail || signedInUser.authEmail)
                  ? {
                      email:
                        signedInUser.email || signedInUser.googleEmail || signedInUser.authEmail,
                    }
                  : {}),
                ...(!existingPhoneUser.name && signedInUser.name
                  ? {
                      name: signedInUser.name,
                      firstName: signedInUser.firstName || signedInUser.name.split(/\s+/)[0] || '',
                    }
                  : {}),
              },
            },
            {
              returnDocument: 'after',
              ...(session ? { session: session as never } : {}),
            },
          ).lean<RawAuthUser | null>()

          if (!updated) {
            // Roll back shell retirement on non-transactional deployments
            await UserModel.updateOne(
              { uid: signedInUser.uid },
              {
                $set: {
                  status: 'active',
                  ...(signedInUser.googleSub ? { googleSub: signedInUser.googleSub } : {}),
                  ...(signedInUser.authEmail ? { authEmail: signedInUser.authEmail } : {}),
                  ...(signedInUser.emailVerified !== undefined
                    ? { emailVerified: Boolean(signedInUser.emailVerified) }
                    : {}),
                  ...(signedInUser.passwordHash ? { passwordHash: signedInUser.passwordHash } : {}),
                  ...(signedInUser.passwordUpdatedAt
                    ? { passwordUpdatedAt: signedInUser.passwordUpdatedAt }
                    : {}),
                },
              },
              session ? { session: session as never } : undefined,
            ).catch(() => null)
            throw new AppError(
              'Unable to link account right now. Please sign in with Mobile OTP.',
              409,
              'GOOGLE_LINK_CONFLICT',
            )
          }

          if (isDbEnabled() && mongoose.connection?.readyState === 1) {
            try {
              const shellCart = await CartModel.findOne(
                { uid: signedInUser.uid },
                undefined,
                session ? { session: session as never } : undefined,
              ).lean<{ items?: Array<{ slug: string; qty: number; itemType?: string }> } | null>()
              if (shellCart?.items?.length) {
                const targetCart = await CartModel.findOne(
                  { uid: existingPhoneUser.uid },
                  undefined,
                  session ? { session: session as never } : undefined,
                )
                if (targetCart) {
                  const bySlug = new Map(targetCart.items.map((it) => [it.slug, it]))
                  for (const item of shellCart.items) {
                    const existingItem = bySlug.get(item.slug)
                    if (existingItem && existingItem.itemType !== 'custom-hamper') {
                      existingItem.qty = Math.min(50, (existingItem.qty || 1) + (item.qty || 1))
                    } else {
                      targetCart.items.push(item as never)
                    }
                  }
                  await targetCart.save(session ? { session: session as never } : undefined)
                  await CartModel.deleteOne(
                    { uid: signedInUser.uid },
                    session ? { session: session as never } : undefined,
                  )
                } else {
                  await CartModel.updateOne(
                    { uid: signedInUser.uid },
                    { $set: { uid: existingPhoneUser.uid } },
                    session ? { session: session as never } : undefined,
                  )
                }
              }

              const shellWishlist = await WishlistModel.findOne(
                { uid: signedInUser.uid },
                undefined,
                session ? { session: session as never } : undefined,
              ).lean<{ slugs?: string[] } | null>()
              if (shellWishlist?.slugs?.length) {
                await WishlistModel.updateOne(
                  { uid: existingPhoneUser.uid },
                  { $addToSet: { slugs: { $each: shellWishlist.slugs } } },
                  { upsert: true, ...(session ? { session: session as never } : {}) },
                )
              }
            } catch (mergeErr) {
              console.warn('[customer-identity] non-fatal cart/wishlist merge skip:', (mergeErr as Error)?.message)
            }
          }

          await logAuthEvent({
            event: 'google_linked',
            uid: updated.uid,
            phoneMasked,
            emailMasked: maskEmailAddress(signedInUser.googleEmail || signedInUser.email),
            phoneHash: currentKey,
            ip,
            metadata: { mode: 'merged-on-phone-verify', retiredUid: signedInUser.uid },
          })

          return {
            ...resolveUserFields({ ...updated, phoneVerified: true }, e164Phone),
            phoneVerified: true,
            isProfileComplete: mergedComplete,
            isNewUser: false,
            googleLinked: true,
          }
        }

        // Unverified Google-first user verifying an unclaimed phone number in-place
        const nextComplete = computeProfileComplete(signedInUser)
        await UserModel.updateOne(
          { uid: signedInUser.uid },
          {
            $set: {
              phone: e164Phone,
              phoneKey: currentKey,
              phoneKeyVersion: currentVersion,
              phoneVerified: true,
              status: 'active',
              isProfileComplete: nextComplete,
              lastLoginAt: new Date(),
            },
          },
          session ? { session: session as never } : undefined,
        )

        await logAuthEvent({
          event: 'otp_verified',
          uid: signedInUser.uid,
          phoneMasked,
          emailMasked: maskEmailAddress(signedInUser.googleEmail || signedInUser.email),
          phoneHash: currentKey,
          ip,
          metadata: { mode: 'google-first-phone-verified' },
        })

        return {
          ...resolveUserFields({ ...signedInUser, phone: e164Phone, phoneVerified: true }, e164Phone),
          phoneVerified: true,
          isProfileComplete: nextComplete,
          isNewUser: false,
          googleLinked: Boolean(signedInUser.googleSub),
        }
      }
    }

    if (pendingGoogleLink) {
      // Check if googleSub is already bound to a different user
      const existingGoogleUser = await UserModel.findOne(
        { googleSub: pendingGoogleLink.googleSub },
        undefined,
        session ? { session: session as never } : undefined,
      )
        .select('uid phoneKey phone')
        .lean<{ uid: string; phoneKey?: string; phone?: string } | null>()

      if (
        existingGoogleUser &&
        (!existingPhoneUser || existingGoogleUser.uid !== existingPhoneUser.uid)
      ) {
        await consumePendingGoogleLinkToken(pendingGoogleLink)
        await logAuthEvent({
          event: 'google_link_conflict',
          uid: existingPhoneUser?.uid || '',
          phoneMasked,
          emailMasked: maskEmailAddress(pendingGoogleLink.googleEmail),
          phoneHash: currentKey,
          ip,
          reason: 'Verified Google subject is already linked to a different customer account',
        })
        throw new AppError(
          'This Google account is already linked to a different mobile number. Please sign in with your original mobile number.',
          409,
          'GOOGLE_LINK_CONFLICT',
        )
      }

      // Check if target phone user already has a DIFFERENT googleSub bound
      if (
        existingPhoneUser?.googleSub &&
        existingPhoneUser.googleSub !== pendingGoogleLink.googleSub
      ) {
        await consumePendingGoogleLinkToken(pendingGoogleLink)
        await logAuthEvent({
          event: 'google_link_conflict',
          uid: existingPhoneUser.uid,
          phoneMasked,
          emailMasked: maskEmailAddress(pendingGoogleLink.googleEmail),
          phoneHash: currentKey,
          ip,
          reason: 'Phone user already linked to another Google account',
        })
        throw new AppError(
          'This mobile number is already linked to another Google account. Please sign in directly with Mobile OTP.',
          409,
          'GOOGLE_LINK_CONFLICT',
        )
      }

      // Consume pending-link token one-time atomically BEFORE modifying user records
      const consumed = await consumePendingGoogleLinkToken(pendingGoogleLink)
      if (!consumed) {
        throw new AppError(
          'Your Google sign-in confirmation expired or was already used. Please sign in with Google again.',
          401,
          'PENDING_LINK_INVALID',
        )
      }

      if (existingPhoneUser) {
        // Flow D: link googleSub to existing phone customer atomically without overwriting UID/email/profile
        const updated = await UserModel.findOneAndUpdate(
          {
            uid: existingPhoneUser.uid,
            $or: [
              { googleSub: null },
              { googleSub: { $exists: false } },
              { googleSub: pendingGoogleLink.googleSub },
            ],
          },
          {
            $set: {
              phone: e164Phone,
              phoneKey: currentKey,
              phoneKeyVersion: currentVersion,
              phoneVerified: true,
              googleSub: pendingGoogleLink.googleSub,
              googleEmail: pendingGoogleLink.googleEmail,
              status: 'active',
              lastLoginAt: new Date(),
              isProfileComplete: computeProfileComplete(existingPhoneUser),
            },
          },
          {
            returnDocument: 'after',
            ...(session ? { session: session as never } : {}),
          },
        ).lean<RawAuthUser | null>()

        if (!updated) {
          throw new AppError(
            'Unable to link Google account right now. Please sign in with Mobile OTP.',
            409,
            'GOOGLE_LINK_CONFLICT',
          )
        }

        await logAuthEvent({
          event: 'google_linked',
          uid: updated.uid,
          phoneMasked,
          emailMasked: maskEmailAddress(pendingGoogleLink.googleEmail),
          phoneHash: currentKey,
          ip,
          metadata: { mode: 'existing-phone' },
        })

        return {
          ...resolveUserFields({ ...updated, phoneVerified: true }, e164Phone),
          phoneVerified: true,
          isNewUser: false,
          googleLinked: true,
        }
      }

      // Flow E: first-time Google user + brand-new phone -> create single permanent customer
      const uid = `usr_${randomUUID()}`
      try {
        await UserModel.create(
          [
            {
              uid,
              phone: e164Phone,
              phoneKey: currentKey,
              phoneKeyVersion: currentVersion,
              phoneVerified: true,
              googleSub: pendingGoogleLink.googleSub,
              googleEmail: pendingGoogleLink.googleEmail,
              addresses: [],
              isProfileComplete: false,
              status: 'active',
              sessionVersion: 1,
              tokenVersion: 1,
              lastLoginAt: new Date(),
            },
          ],
          session ? { session: session as never } : undefined,
        )
      } catch (err: unknown) {
        if ((err as { code?: number } | null)?.code === 11000) {
          await logAuthEvent({
            event: 'google_link_conflict',
            phoneMasked,
            emailMasked: maskEmailAddress(pendingGoogleLink.googleEmail),
            phoneHash: currentKey,
            ip,
            reason: 'Concurrent duplicate key conflict while creating linked Google+Phone user',
          })
          throw new AppError(
            'Account linking conflicted with a concurrent sign-in. Please retry.',
            409,
            'GOOGLE_LINK_CONFLICT',
          )
        }
        throw err
      }

      await logAuthEvent({
        event: 'google_linked',
        uid,
        phoneMasked,
        emailMasked: maskEmailAddress(pendingGoogleLink.googleEmail),
        phoneHash: currentKey,
        ip,
        metadata: { mode: 'new-user' },
      })

      return {
        uid,
        phone: e164Phone,
        name: '',
        firstName: '',
        email: '',
        phoneVerified: true,
        isProfileComplete: false,
        sessionVersion: 1,
        isNewUser: true,
        googleLinked: true,
      }
    }

    // Flow B: Existing user via Phone OTP
    if (existingPhoneUser) {
      const nextComplete = computeProfileComplete(existingPhoneUser)
      await UserModel.updateOne(
        { uid: existingPhoneUser.uid },
        {
          $set: {
            phone: e164Phone,
            phoneKey: currentKey,
            phoneKeyVersion: currentVersion,
            phoneVerified: true,
            status: 'active',
            isProfileComplete: nextComplete,
            lastLoginAt: new Date(),
          },
        },
        session ? { session: session as never } : undefined,
      )
      return {
        ...resolveUserFields({ ...existingPhoneUser, phoneVerified: true }, e164Phone),
        phoneVerified: true,
        isProfileComplete: nextComplete,
        isNewUser: false,
        googleLinked: Boolean(existingPhoneUser.googleSub),
      }
    }

    // Flow A: Brand-new user via Phone OTP (race-safe E11000 handling)
    const uid = `usr_${randomUUID()}`
    try {
      await UserModel.create(
        [
          {
            uid,
            phone: e164Phone,
            phoneKey: currentKey,
            phoneKeyVersion: currentVersion,
            phoneVerified: true,
            addresses: [],
            isProfileComplete: false,
            status: 'active',
            sessionVersion: 1,
            tokenVersion: 1,
            lastLoginAt: new Date(),
          },
        ],
        session ? { session: session as never } : undefined,
      )
      return {
        uid,
        phone: e164Phone,
        name: '',
        firstName: '',
        email: '',
        phoneVerified: true,
        isProfileComplete: false,
        sessionVersion: 1,
        isNewUser: true,
        googleLinked: false,
      }
    } catch (err: unknown) {
      if ((err as { code?: number } | null)?.code === 11000) {
        const winner = await findExistingUserByPhoneOrKey(e164Phone, allKeys, session)
        if (winner) {
          if (isUserBlocked(winner)) {
            throw new AppError('Account is currently restricted.', 403, 'ACCOUNT_BLOCKED')
          }
          return {
            ...resolveUserFields({ ...winner, phoneVerified: true }, e164Phone),
            phoneVerified: true,
            isNewUser: false,
            googleLinked: Boolean(winner.googleSub),
          }
        }
      }
      throw err
    }
  })
}
