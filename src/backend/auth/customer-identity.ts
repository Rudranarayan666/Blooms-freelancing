import { randomUUID } from 'crypto'
import { connectToDatabase } from '@/backend/database/mongodb'
import { UserModel } from '@/backend/database/models'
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
  const email = (u.email || '').trim()
  const sessionVersion = u.sessionVersion ?? u.tokenVersion ?? 1
  return {
    uid: u.uid,
    phone: u.phone || e164Phone,
    name,
    firstName,
    email,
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
    'uid phone phoneKey phoneKeyVersion phoneVerified googleSub googleEmail name firstName email isBlocked status isProfileComplete sessionVersion tokenVersion',
  )
  const byKey = await qByKey.lean<RawAuthUser | null>()
  if (byKey) return byKey

  const qByPhone = UserModel.findOne(
    { phone: { $in: [e164Phone, digits, `91${digits}`] } },
    undefined,
    session ? { session: session as never } : undefined,
  ).select(
    'uid phone phoneKey phoneKeyVersion phoneVerified googleSub googleEmail name firstName email isBlocked status isProfileComplete sessionVersion tokenVersion',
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
      isNewUser: false,
      googleLinked: true,
    },
  }
}

/**
 * Atomically resolves/creates a customer account after verified MSG91 phone OTP (Flows A, B, D, E).
 * Handles concurrent user creation and atomic Google subject linking safely without overwriting
 * existing accounts or creating duplicate phone/Google identities.
 */
export async function resolveVerifiedPhoneIdentity(params: {
  e164Phone: string
  pendingGoogleLink?: PendingGoogleLinkClaims | null
  ip?: string
}): Promise<ResolvedCustomerIdentity> {
  await connectToDatabase()
  const { e164Phone, pendingGoogleLink, ip } = params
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
          ...resolveUserFields(updated, e164Phone),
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
        ...resolveUserFields(existingPhoneUser, e164Phone),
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
            ...resolveUserFields(winner, e164Phone),
            isNewUser: false,
            googleLinked: Boolean(winner.googleSub),
          }
        }
      }
      throw err
    }
  })
}
