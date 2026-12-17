import dotenv from 'dotenv'
import path from 'node:path'
import mongoose from 'mongoose'
import { createHmac } from 'crypto'
import { getPhoneHmacConfig, isDbEnabled } from '../src/backend/config/env'
import { connectToDatabase } from '../src/backend/database/mongodb'
import { UserModel } from '../src/backend/database/models'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

function normalizeIndianE164(raw: string | undefined | null): string | null {
  if (!raw) return null
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) return `+91${digits}`
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return `+${digits}`
  }
  if (digits.length > 10 && /^[6-9]\d{9}$/.test(digits.slice(-10)) && digits.startsWith('91')) {
    return `+91${digits.slice(-10)}`
  }
  return null
}

function computePhoneKeyForMigration(e164: string, secret: string): string {
  return createHmac('sha256', secret).update(`bb_phone_key_v1:${e164}`).digest('hex')
}

/**
 * Safe, idempotent migration from legacy Firebase-UID User records to phoneKey + Google OIDC schema.
 * Preserves existing `uid` values so Orders, Carts, Wishlists, Reviews, and RevokedSubjects
 * remain intact while normalizing `phone`, backfilling `phoneKey`, `phoneVerified`,
 * `isProfileComplete`, `sessionVersion`, and `status`.
 *
 * Usage:
 *   npx tsx --conditions=react-server scripts/migrate-firebase-users-to-phone.ts          # dry run
 *   npx tsx --conditions=react-server scripts/migrate-firebase-users-to-phone.ts --commit # apply
 */
async function main() {
  const commit = process.argv.includes('--commit')
  if (!isDbEnabled()) {
    console.log('[migrate-users] MONGODB_URI is not set. Nothing to migrate.')
    return
  }

  const phoneHmac = getPhoneHmacConfig()
  if (!phoneHmac.secret || phoneHmac.secret.length < 16) {
    throw new Error('PHONE_HMAC_SECRET (>= 16 chars) is required to run user migration safely.')
  }

  await connectToDatabase()
  const users = await UserModel.find({})
    .select('uid phone phoneKey phoneKeyVersion phoneVerified name firstName isBlocked isProfileComplete status sessionVersion tokenVersion')
    .lean()

  if (users.length === 0) {
    console.log('[migrate-users] 0 user documents found; schema & indexes are ready.')
    await mongoose.disconnect()
    return
  }

  const seenPhones = new Map<string, string>()
  let updated = 0
  const warnings: string[] = []

  for (const user of users) {
    const normalizedPhone = normalizeIndianE164(user.phone)
    if (!normalizedPhone) {
      warnings.push(`User ${user.uid} has missing or non-Indian phone value; manual review needed.`)
      continue
    }

    const duplicateUid = seenPhones.get(normalizedPhone)
    if (duplicateUid) {
      warnings.push(`Duplicate normalized phone conflict between ${duplicateUid} and ${user.uid}.`)
      continue
    }
    seenPhones.set(normalizedPhone, user.uid)

    const nextPhoneKey = computePhoneKeyForMigration(normalizedPhone, phoneHmac.secret)
    const hasFirstName = Boolean((user.firstName || user.name || '').trim())
    const nextProfileComplete = Boolean(user.isProfileComplete || hasFirstName)
    const nextStatus = user.status ?? (user.isBlocked ? 'blocked' : 'active')
    const nextSessionVersion = user.sessionVersion ?? user.tokenVersion ?? 1

    if (
      user.phone !== normalizedPhone ||
      user.phoneKey !== nextPhoneKey ||
      user.phoneKeyVersion !== phoneHmac.currentVersion ||
      user.phoneVerified !== true ||
      Boolean(user.isProfileComplete) !== nextProfileComplete ||
      user.status !== nextStatus ||
      user.sessionVersion !== nextSessionVersion
    ) {
      if (commit) {
        await UserModel.updateOne(
          { _id: user._id },
          {
            $set: {
              phone: normalizedPhone,
              phoneKey: nextPhoneKey,
              phoneKeyVersion: phoneHmac.currentVersion,
              phoneVerified: true,
              isProfileComplete: nextProfileComplete,
              status: nextStatus,
              sessionVersion: nextSessionVersion,
              tokenVersion: nextSessionVersion,
            },
          },
        )
      }
      updated += 1
    }
  }

  console.log(
    `[migrate-users] Mode=${commit ? 'COMMIT' : 'DRY_RUN'} Total=${users.length} PendingUpdates=${updated} Warnings=${warnings.length}`,
  )
  for (const w of warnings) {
    console.warn(`[migrate-users] WARN: ${w}`)
  }

  await mongoose.disconnect()
}

main().catch(async (err) => {
  console.error('[migrate-users] Fatal:', err)
  await mongoose.disconnect().catch(() => null)
  process.exit(1)
})
