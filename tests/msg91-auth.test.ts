import test from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { exportJWK, generateKeyPair, createLocalJWKSet, SignJWT } from 'jose'
import { assertProductionAuthEnv } from '../src/backend/config/env'
import {
  getCandidatePhoneKeys,
  hashIndianPhone,
  maskIndianPhone,
  Msg91OtpProvider,
  normalizeIndianE164,
} from '../src/backend/auth/otp-provider'
import { retryMsg91Otp, sendMsg91Otp, verifyMsg91Otp } from '../src/backend/auth/msg91'
import {
  createCustomerSession,
  CUSTOMER_COOKIE_NAME,
  getCustomerSession,
  logoutAllCustomerSessions,
} from '../src/backend/auth/customer-auth'
import {
  completeGoogleOAuthCallback,
  createPendingGoogleLinkToken,
  PENDING_GOOGLE_LINK_COOKIE_NAME,
  startGoogleOAuthTransaction,
  verifyPendingGoogleLinkToken,
} from '../src/backend/auth/google-oidc'
import {
  resolveGoogleSignInIdentity,
  resolveReturningGoogleUser,
  resolveVerifiedPhoneIdentity,
} from '../src/backend/auth/customer-identity'
import {
  encodeSignedToken,
  getRuntimeDevSecret,
  resolveSigningSecret,
} from '../src/backend/security/hmac-token'
import { verifyTurnstileToken } from '../src/backend/security/turnstile'
import {
  ADMIN_COOKIE_NAME,
  getAdminSession,
} from '../src/backend/auth/admin-auth'
import { encodeAdminToken } from '../src/backend/auth/admin-token'
import { getOrdersByCustomer } from '../src/backend/orders/order-service'
import {
  AdminUserModel,
  AuthAuditLogModel,
  CartModel,
  OAuthTransactionModel,
  OrderModel,
  OtpChallengeModel,
  PendingGoogleLinkModel,
  RateLimitModel,
  RevokedSubjectModel,
  RevokedTokenModel,
  SmsMonthlyQuotaModel,
  UserModel,
  WishlistModel,
} from '../src/backend/database/models'
import { completeCustomerProfile } from '../src/backend/customers/customer-service'
import { handleCustomerLogout as logoutPost, handleCustomerLogoutAll as logoutAllPost, handleGoogleCallback as googleCallbackGet, handleGooglePendingCancel as googlePendingPost, handleGooglePendingGet as googlePendingGet, handleGoogleStart as googleStartGet, handleOtpResend as otpResendPost, handleOtpSend as otpSendPost, handleOtpVerify as otpVerifyPost } from '../src/backend/routes/auth'
import { handleCompleteProfile as completeProfilePost } from '../src/backend/routes/customer'
import { handleCheckoutPost as checkoutPost, handleRazorpayOrderCreate as rzpOrderPost, handleRazorpayVerify as rzpVerifyPost } from '../src/backend/routes/commerce'

type AnyRecord = Record<string, unknown>

function matchesFilterValue(docVal: unknown, cond: unknown): boolean {
  if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
    const obj = cond as AnyRecord
    if ('$in' in obj && Array.isArray(obj.$in)) return obj.$in.includes(docVal)
    if ('$ne' in obj) return docVal !== obj.$ne
    if ('$exists' in obj) return obj.$exists ? docVal !== undefined : docVal === undefined
    if ('$lt' in obj) return Number(docVal ?? 0) < Number(obj.$lt)
    if ('$gt' in obj) {
      const target = obj.$gt instanceof Date ? obj.$gt.getTime() : Number(obj.$gt)
      const val = docVal instanceof Date ? docVal.getTime() : new Date(String(docVal ?? 0)).getTime()
      return val > target
    }
    if ('$lte' in obj) {
      const target = obj.$lte instanceof Date ? obj.$lte.getTime() : Number(obj.$lte)
      if (docVal === undefined || docVal === null) return false
      const val = docVal instanceof Date ? docVal.getTime() : new Date(String(docVal)).getTime()
      return val <= target
    }
  }
  return docVal === cond
}

function matchesDocFilter(doc: AnyRecord, filter: AnyRecord): boolean {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === '$or' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesDocFilter(doc, sub as AnyRecord))) return false
      continue
    }
    if (key === '$and' && Array.isArray(cond)) {
      if (!cond.every((sub) => matchesDocFilter(doc, sub as AnyRecord))) return false
      continue
    }
    if (!matchesFilterValue(doc[key], cond)) return false
  }
  return true
}

function installInMemoryAuthDbStub() {
  const prevEnv = {
    MONGODB_URI: process.env.MONGODB_URI,
    CUSTOMER_SESSION_SECRET: process.env.CUSTOMER_SESSION_SECRET,
    SESSION_SECRET: process.env.SESSION_SECRET,
    PHONE_HMAC_SECRET: process.env.PHONE_HMAC_SECRET,
    PHONE_HMAC_KEY_VERSION: process.env.PHONE_HMAC_KEY_VERSION,
    PHONE_HMAC_LEGACY_SECRETS: process.env.PHONE_HMAC_LEGACY_SECRETS,
    MSG91_MONTHLY_OTP_CAP: process.env.MSG91_MONTHLY_OTP_CAP,
    MSG91_VOICE_FALLBACK_ENABLED: process.env.MSG91_VOICE_FALLBACK_ENABLED,
  }
  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/msg91_unit_stub'
  process.env.CUSTOMER_SESSION_SECRET = 'test_customer_session_secret_32_bytes!!'
  process.env.SESSION_SECRET = 'test_admin_session_secret_32_bytes_ok!'
  process.env.PHONE_HMAC_SECRET = 'independent_phone_hmac_secret_32_bytes!'
  process.env.PHONE_HMAC_KEY_VERSION = '1'
  delete process.env.PHONE_HMAC_LEGACY_SECRETS
  process.env.MSG91_MONTHLY_OTP_CAP = '5000'
  process.env.MSG91_VOICE_FALLBACK_ENABLED = 'false'

  const challenges = new Map<string, AnyRecord>()
  const users = new Map<string, AnyRecord>()
  const oauthTxs = new Map<string, AnyRecord>()
  const pendingLinks = new Map<string, AnyRecord>()
  const smsQuotas = new Map<string, AnyRecord>()
  const rateLimits = new Map<string, { key: string; count: number; expiresAt: Date }>()
  const revokedTokens = new Set<string>()
  const revokedSubjects = new Map<string, { subject: string; revokedBefore: Date; deleted: boolean }>()
  const auditLogs: AnyRecord[] = []

  const g = globalThis as unknown as {
    _mongoose?: { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null }
  }
  const origReadyDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState')
  let mockReadyState = 1
  Object.defineProperty(mongoose.connection, 'readyState', {
    get: () => mockReadyState,
    set: (v: number) => {
      mockReadyState = v
    },
    configurable: true,
  })
  const origConnect = mongoose.connect
  const origStartSession = mongoose.startSession
    ; (mongoose as unknown as { connect: () => Promise<typeof mongoose> }).connect = async () => mongoose
    ; (mongoose as unknown as { startSession: () => Promise<unknown> }).startSession = async () => ({
      withTransaction: async (fn: () => Promise<void>) => {
        await fn()
      },
      endSession: async () => undefined,
    })
  if (g._mongoose) {
    g._mongoose.conn = mongoose
    g._mongoose.promise = Promise.resolve(mongoose)
  } else {
    g._mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) }
  }

  const modelEntries = Object.values(mongoose.models)
  const savedIndexStubs: Array<() => void> = []
  for (const m of modelEntries) {
    const origIndexes = m.collection?.indexes
    const origCreate = m.createIndexes
    const origCount = m.countDocuments
    const origAgg = m.aggregate
    const col = m.collection as unknown as { indexes: () => Promise<unknown[]> }
    col.indexes = async () => [
      { name: 'customer.uid_1_idempotencyKey_1', unique: true },
      { name: 'provider_1_eventId_1', unique: true },
      { name: 'razorpayOrderId_1', unique: true },
      { name: 'orderNumber_1', unique: true },
      { name: 'uid_1', unique: true },
      { name: 'code_1', unique: true },
      { name: 'slug_1', unique: true },
      { name: 'key_1', unique: true },
      { name: 'jti_1', unique: true },
      { name: 'phoneHash_1', unique: true },
      { name: 'phoneKey_1', unique: true },
      { name: 'googleSub_1', unique: true },
      { name: 'authEmail_1', unique: true },
      { name: 'challengeKey_1', unique: true },
      { name: 'txId_1', unique: true },
      { name: 'pendingId_1', unique: true },
      { name: 'monthKey_1', unique: true },
    ]
      ; (m as unknown as { createIndexes: () => Promise<void> }).createIndexes = async () => undefined
      ; (m as unknown as { countDocuments: () => Promise<number> }).countDocuments = async () => 0
      ; (m as unknown as { aggregate: () => Promise<unknown[]> }).aggregate = async () => []
    savedIndexStubs.push(() => {
      if (origIndexes) col.indexes = origIndexes
        ; (m as unknown as { createIndexes: typeof origCreate }).createIndexes = origCreate
        ; (m as unknown as { countDocuments: typeof origCount }).countDocuments = origCount
        ; (m as unknown as { aggregate: typeof origAgg }).aggregate = origAgg
    })
  }

  function wrapQuery<T>(result: T) {
    const q = {
      select: () => q,
      sort: () => q,
      lean: async () => result,
      then: (resolve: (val: T) => unknown, reject?: (err: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    }
    return q
  }

  // OtpChallengeModel
  const origOtp = {
    findOne: OtpChallengeModel.findOne,
    findOneAndUpdate: OtpChallengeModel.findOneAndUpdate,
    updateOne: OtpChallengeModel.updateOne,
  }
    ; (OtpChallengeModel as unknown as AnyRecord).findOne = (filter: AnyRecord) => {
      for (const c of challenges.values()) {
        if (matchesDocFilter(c, filter)) return wrapQuery({ ...c })
      }
      return wrapQuery(null)
    }
    ; (OtpChallengeModel as unknown as AnyRecord).updateOne = async (
      filter: AnyRecord,
      update: { $set?: AnyRecord },
    ) => {
      const doc = filter.phoneHash ? challenges.get(String(filter.phoneHash)) : undefined
      if (!doc || !matchesDocFilter(doc, filter)) return { matchedCount: 0, modifiedCount: 0 }
      if (update.$set) Object.assign(doc, update.$set)
      return { matchedCount: 1, modifiedCount: 1 }
    }
    ; (OtpChallengeModel as unknown as AnyRecord).findOneAndUpdate = (
      filter: AnyRecord,
      update: { $set?: AnyRecord; $unset?: AnyRecord; $inc?: AnyRecord },
      options?: { upsert?: boolean; returnDocument?: string; new?: boolean },
    ) => {
      const phoneHash = String(filter.phoneHash || '')
      let doc = challenges.get(phoneHash)
      if (!doc && options?.upsert) {
        doc = { phoneHash, attempts: 0 }
        challenges.set(phoneHash, doc)
      }
      if (!doc || !matchesDocFilter(doc, filter)) return wrapQuery(null)

      const before = { ...doc }
      if (update.$inc) {
        for (const [k, v] of Object.entries(update.$inc)) {
          doc[k] = Number(doc[k] ?? 0) + Number(v)
        }
      }
      if (update.$set) Object.assign(doc, update.$set)
      if (update.$unset) {
        for (const k of Object.keys(update.$unset)) delete doc[k]
      }
      return wrapQuery(options?.returnDocument === 'before' ? before : { ...doc })
    }

  // OAuthTransactionModel
  const origOAuthTx = {
    create: OAuthTransactionModel.create,
    findOneAndUpdate: OAuthTransactionModel.findOneAndUpdate,
  }
    ; (OAuthTransactionModel as unknown as AnyRecord).create = async (doc: AnyRecord) => {
      oauthTxs.set(String(doc.txId), { ...doc })
      return doc
    }
    ; (OAuthTransactionModel as unknown as AnyRecord).findOneAndUpdate = (
      filter: AnyRecord,
      update: { $set?: AnyRecord },
      options?: { returnDocument?: string },
    ) => {
      const tx = oauthTxs.get(String(filter.txId || ''))
      if (!tx || !matchesDocFilter(tx, filter)) return wrapQuery(null)
      const before = { ...tx }
      if (update.$set) Object.assign(tx, update.$set)
      return wrapQuery(options?.returnDocument === 'before' ? before : { ...tx })
    }

  // PendingGoogleLinkModel
  const origPending = {
    create: PendingGoogleLinkModel.create,
    findOne: PendingGoogleLinkModel.findOne,
    findOneAndUpdate: PendingGoogleLinkModel.findOneAndUpdate,
  }
    ; (PendingGoogleLinkModel as unknown as AnyRecord).create = async (doc: AnyRecord) => {
      pendingLinks.set(String(doc.pendingId), { ...doc })
      return doc
    }
    ; (PendingGoogleLinkModel as unknown as AnyRecord).findOne = (filter: AnyRecord) => {
      for (const p of pendingLinks.values()) {
        if (matchesDocFilter(p, filter)) return wrapQuery({ ...p })
      }
      return wrapQuery(null)
    }
    ; (PendingGoogleLinkModel as unknown as AnyRecord).findOneAndUpdate = (
      filter: AnyRecord,
      update: { $set?: AnyRecord },
      options?: { returnDocument?: string },
    ) => {
      const p = pendingLinks.get(String(filter.pendingId || ''))
      if (!p || !matchesDocFilter(p, filter)) return wrapQuery(null)
      const before = { ...p }
      if (update.$set) Object.assign(p, update.$set)
      return wrapQuery(options?.returnDocument === 'before' ? before : { ...p })
    }

  // SmsMonthlyQuotaModel
  const origQuota = {
    findOneAndUpdate: SmsMonthlyQuotaModel.findOneAndUpdate,
  }
    ; (SmsMonthlyQuotaModel as unknown as AnyRecord).findOneAndUpdate = (
      filter: AnyRecord,
      update: { $inc?: { count: number }; $set?: AnyRecord; $setOnInsert?: AnyRecord },
      options?: { upsert?: boolean },
    ) => {
      const monthKey = String(filter.monthKey || '')
      let q = smsQuotas.get(monthKey)
      if (!q && options?.upsert) {
        q = { monthKey, count: 0, ...(update.$setOnInsert ?? {}) }
        smsQuotas.set(monthKey, q)
      }
      if (!q || !matchesDocFilter(q, filter)) return wrapQuery(null)
      if (update.$inc?.count) q.count = Number(q.count ?? 0) + update.$inc.count
      if (update.$set) Object.assign(q, update.$set)
      return wrapQuery({ ...q })
    }

  // RateLimitModel
  const origRl = {
    findOne: RateLimitModel.findOne,
    findOneAndUpdate: RateLimitModel.findOneAndUpdate,
    updateOne: RateLimitModel.updateOne,
  }
    ; (RateLimitModel as unknown as AnyRecord).findOne = (filter: { key: string; expiresAt?: { $gt: Date } }) => {
      const entry = rateLimits.get(filter.key)
      if (!entry || entry.expiresAt.getTime() <= Date.now()) return wrapQuery(null)
      return wrapQuery({ ...entry })
    }
    ; (RateLimitModel as unknown as AnyRecord).findOneAndUpdate = (
      filter: { key: string; expiresAt?: { $gt: Date } },
      update: { $inc?: { count: number }; $setOnInsert?: { key: string; expiresAt: Date } },
      options?: { upsert?: boolean },
    ) => {
      const now = new Date()
      let entry = rateLimits.get(filter.key)
      if ((!entry || entry.expiresAt.getTime() <= now.getTime()) && options?.upsert) {
        entry = {
          key: filter.key,
          count: 0,
          expiresAt: update.$setOnInsert?.expiresAt ?? new Date(now.getTime() + 60_000),
        }
        rateLimits.set(filter.key, entry)
      }
      if (!entry || entry.expiresAt.getTime() <= now.getTime()) return wrapQuery(null)
      if (update.$inc?.count) entry.count += update.$inc.count
      return wrapQuery({ ...entry })
    }
    ; (RateLimitModel as unknown as AnyRecord).updateOne = async (
      filter: { key: string },
      update: { $set?: { count: number; expiresAt: Date } },
    ) => {
      if (update.$set) {
        rateLimits.set(filter.key, {
          key: filter.key,
          count: update.$set.count,
          expiresAt: update.$set.expiresAt,
        })
      }
      return { matchedCount: 1, modifiedCount: 1 }
    }

  // UserModel (supports both single doc & [doc] array create + unique constraints)
  const origUser = {
    findOne: UserModel.findOne,
    create: UserModel.create,
    updateOne: UserModel.updateOne,
    findOneAndUpdate: UserModel.findOneAndUpdate,
  }
    ; (UserModel as unknown as AnyRecord).findOne = (filter: AnyRecord) => {
      for (const u of users.values()) {
        if (matchesDocFilter(u, filter)) return wrapQuery({ ...u })
      }
      return wrapQuery(null)
    }
    ; (UserModel as unknown as AnyRecord).create = async (docOrDocs: AnyRecord | AnyRecord[]) => {
      const docs = Array.isArray(docOrDocs) ? docOrDocs : [docOrDocs]
      const created: AnyRecord[] = []
      for (const doc of docs) {
        for (const existing of users.values()) {
          if (doc.phoneKey && existing.phoneKey === doc.phoneKey) {
            const err = new Error('E11000 duplicate phoneKey') as Error & { code?: number }
            err.code = 11000
            throw err
          }
          if (typeof doc.googleSub === 'string' && doc.googleSub && existing.googleSub === doc.googleSub) {
            const err = new Error('E11000 duplicate googleSub') as Error & { code?: number }
            err.code = 11000
            throw err
          }
        }
        const record: AnyRecord = {
          tokenVersion: 1,
          sessionVersion: 1,
          addresses: [],
          isBlocked: false,
          status: 'active',
          ...doc,
        }
        users.set(String(record.uid), record)
        created.push(record)
      }
      return Array.isArray(docOrDocs) ? created : created[0]
    }
    ; (UserModel as unknown as AnyRecord).updateOne = async (
      filter: AnyRecord,
      update: { $set?: AnyRecord; $unset?: AnyRecord; $inc?: { tokenVersion?: number; sessionVersion?: number } },
    ) => {
      let target: AnyRecord | undefined
      for (const u of users.values()) {
        if (matchesDocFilter(u, filter)) {
          target = u
          break
        }
      }
      if (!target) return { matchedCount: 0, modifiedCount: 0 }
      if (update.$set) Object.assign(target, update.$set)
      if (update.$unset) {
        for (const k of Object.keys(update.$unset)) delete target[k]
      }
      if (update.$inc?.tokenVersion) {
        target.tokenVersion = Number(target.tokenVersion ?? 1) + update.$inc.tokenVersion
      }
      if (update.$inc?.sessionVersion) {
        target.sessionVersion = Number(target.sessionVersion ?? 1) + update.$inc.sessionVersion
      }
      return { matchedCount: 1, modifiedCount: 1 }
    }
    ; (UserModel as unknown as AnyRecord).findOneAndUpdate = (
      filter: AnyRecord,
      update: { $set?: AnyRecord; $inc?: AnyRecord },
      options?: { returnDocument?: string },
    ) => {
      let target: AnyRecord | undefined
      for (const u of users.values()) {
        if (matchesDocFilter(u, filter)) {
          target = u
          break
        }
      }
      if (!target) return wrapQuery(null)
      const before = { ...target }
      if (update.$set) Object.assign(target, update.$set)
      if (update.$inc) {
        for (const [k, v] of Object.entries(update.$inc)) {
          target[k] = Number(target[k] ?? 0) + Number(v)
        }
      }
      return wrapQuery(options?.returnDocument === 'before' ? before : { ...target })
    }

  // Audit / Revocation simulations
  const origAuditCreate = AuthAuditLogModel.create
  const origAuditCount = AuthAuditLogModel.countDocuments
  const origAuditExists = AuthAuditLogModel.exists
    ; (AuthAuditLogModel as unknown as AnyRecord).create = async (doc: AnyRecord) => {
      auditLogs.push({ ...doc, createdAt: new Date() })
      return doc
    }
    ; (AuthAuditLogModel as unknown as AnyRecord).countDocuments = async () => 0
    ; (AuthAuditLogModel as unknown as AnyRecord).exists = async () => null

  const origRevTokenExists = RevokedTokenModel.exists
  const origRevTokenUpdate = RevokedTokenModel.updateOne
  const origRevTokenCreate = RevokedTokenModel.create
    ; (RevokedTokenModel as unknown as AnyRecord).exists = async (filter: { jti: string }) =>
      revokedTokens.has(filter.jti) ? { _id: filter.jti } : null
    ; (RevokedTokenModel as unknown as AnyRecord).updateOne = async (filter: { jti: string }) => {
      revokedTokens.add(filter.jti)
      return { matchedCount: 1, modifiedCount: 1 }
    }
    ; (RevokedTokenModel as unknown as AnyRecord).create = async (doc: { jti: string }) => {
      if (revokedTokens.has(doc.jti)) {
        const err = new Error('E11000 duplicate jti') as Error & { code?: number }
        err.code = 11000
        throw err
      }
      revokedTokens.add(doc.jti)
      return doc
    }

  const origRevSubjFind = RevokedSubjectModel.findOne
  const origRevSubjUpdate = RevokedSubjectModel.updateOne
    ; (RevokedSubjectModel as unknown as AnyRecord).findOne = (filter: { subject: string }) =>
      wrapQuery(revokedSubjects.get(filter.subject) ?? null)
    ; (RevokedSubjectModel as unknown as AnyRecord).updateOne = async (
      filter: { subject: string },
      update: { $set?: { revokedBefore: Date; deleted: boolean } },
    ) => {
      if (update.$set) {
        revokedSubjects.set(filter.subject, {
          subject: filter.subject,
          revokedBefore: update.$set.revokedBefore,
          deleted: update.$set.deleted,
        })
      }
      return { matchedCount: 1, modifiedCount: 1 }
    }

  const origCartFind = CartModel.findOne
  const origWishlistFind = WishlistModel.findOne
    ; (CartModel as unknown as AnyRecord).findOne = () => wrapQuery(null)
    ; (WishlistModel as unknown as AnyRecord).findOne = () => wrapQuery(null)

  return {
    challenges,
    users,
    oauthTxs,
    pendingLinks,
    smsQuotas,
    rateLimits,
    revokedTokens,
    revokedSubjects,
    auditLogs,
    setDbReady(ready: boolean) {
      mockReadyState = ready ? 1 : 0
    },
    restore() {
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
      ; (mongoose as unknown as { connect: typeof origConnect }).connect = origConnect
        ; (mongoose as unknown as { startSession: typeof origStartSession }).startSession = origStartSession
      if (origReadyDesc) {
        Object.defineProperty(mongoose.connection, 'readyState', origReadyDesc)
      }
      for (const fn of savedIndexStubs) fn()
      OtpChallengeModel.findOne = origOtp.findOne
      OtpChallengeModel.findOneAndUpdate = origOtp.findOneAndUpdate
      OtpChallengeModel.updateOne = origOtp.updateOne
      CartModel.findOne = origCartFind
      WishlistModel.findOne = origWishlistFind
      OAuthTransactionModel.create = origOAuthTx.create
      OAuthTransactionModel.findOneAndUpdate = origOAuthTx.findOneAndUpdate
      PendingGoogleLinkModel.create = origPending.create
      PendingGoogleLinkModel.findOne = origPending.findOne
      PendingGoogleLinkModel.findOneAndUpdate = origPending.findOneAndUpdate
      SmsMonthlyQuotaModel.findOneAndUpdate = origQuota.findOneAndUpdate
      RateLimitModel.findOne = origRl.findOne
      RateLimitModel.findOneAndUpdate = origRl.findOneAndUpdate
      RateLimitModel.updateOne = origRl.updateOne
      UserModel.findOne = origUser.findOne
      UserModel.create = origUser.create
      UserModel.updateOne = origUser.updateOne
      UserModel.findOneAndUpdate = origUser.findOneAndUpdate
      AuthAuditLogModel.create = origAuditCreate
      AuthAuditLogModel.countDocuments = origAuditCount
      AuthAuditLogModel.exists = origAuditExists
      RevokedTokenModel.exists = origRevTokenExists
      RevokedTokenModel.updateOne = origRevTokenUpdate
      RevokedTokenModel.create = origRevTokenCreate
      RevokedSubjectModel.findOne = origRevSubjFind
      RevokedSubjectModel.updateOne = origRevSubjUpdate
    },
  }
}

test('Indian phone normalization, key versioning rotation, and independent HMAC domain work cleanly', () => {
  assert.equal(normalizeIndianE164('9876543210'), '+919876543210')
  assert.equal(normalizeIndianE164('+91 98765-43210'), '+919876543210')
  assert.equal(normalizeIndianE164('+14155552671'), null)
  assert.equal(normalizeIndianE164('5123456789'), null)
  assert.equal(maskIndianPhone('+919876543210'), '******3210')

  const stub = installInMemoryAuthDbStub()
  try {
    const hCurrent = hashIndianPhone('+919876543210')
    assert.equal(hCurrent.length, 64)
    assert.equal(hCurrent.includes('9876543210'), false)
    // Independent from session secret
    assert.notEqual(
      hCurrent,
      hashIndianPhone('+919876543210', process.env.CUSTOMER_SESSION_SECRET),
    )

    // Key rotation lookup includes both current key and legacy key
    process.env.PHONE_HMAC_LEGACY_SECRETS = process.env.PHONE_HMAC_SECRET
    process.env.PHONE_HMAC_SECRET = 'rotated_new_phone_hmac_secret_32_chars!'
    process.env.PHONE_HMAC_KEY_VERSION = '2'
    const rotated = getCandidatePhoneKeys('+919876543210')
    assert.equal(rotated.currentVersion, 2)
    assert.equal(rotated.allKeys.length, 2)
    assert.equal(rotated.allKeys.includes(hCurrent), true)
    assert.notEqual(rotated.currentKey, hCurrent)
  } finally {
    stub.restore()
  }
})

test('MSG91 POST verify/retry client retries 5xx, masks secrets on timeout, and respects voice toggle', async () => {
  const prevFetch = globalThis.fetch
  const prevKey = process.env.MSG91_AUTH_KEY
  const prevTpl = process.env.MSG91_TEMPLATE_ID
  const prevSender = process.env.MSG91_SENDER_ID

  process.env.MSG91_AUTH_KEY = 'secret_msg91_authkey_xyz'
  process.env.MSG91_TEMPLATE_ID = 'tmpl_12345'
  process.env.MSG91_SENDER_ID = 'BLMBLS'

  try {
    // 1. 5xx then 200 retry succeeds, verify uses POST without OTP in error messages
    let calls = 0
    let sawVerifyPost = false
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls += 1
      const href = String(url)
      if (href.includes('/otp/verify')) {
        assert.equal(init?.method, 'POST')
        sawVerifyPost = true
        return new Response(JSON.stringify({ type: 'success', message: 'OTP verified success' }), { status: 200 })
      }
      if (calls === 1) {
        return new Response(JSON.stringify({ type: 'error', message: 'upstream' }), { status: 502 })
      }
      return new Response(JSON.stringify({ type: 'success', request_id: 'req_ok_5xx' }), { status: 200 })
    }) as typeof fetch

    const res = await sendMsg91Otp('919876543210')
    assert.equal(calls, 2)
    assert.equal(res.requestId, 'req_ok_5xx')
    const okVerify = await verifyMsg91Otp('919876543210', '123456')
    assert.equal(sawVerifyPost, true)
    assert.equal(okVerify.verified, true)

    // 2. HTTP 200 with non-success MSG91 body type is NOT treated as verified
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ type: 'error', message: 'OTP not match' }), { status: 200 })) as typeof fetch
    const fake200 = await verifyMsg91Otp('919876543210', '000000')
    assert.equal(fake200.verified, false)

    // 3. Timeout fails gracefully with 503 and never leaks authkey
    let timeoutCalls = 0
    globalThis.fetch = (async () => {
      timeoutCalls += 1
      const err = new Error('The operation timed out')
      err.name = 'TimeoutError'
      throw err
    }) as typeof fetch

    await assert.rejects(
      () => retryMsg91Otp('919876543210', 'text'),
      (err: Error & { status?: number; code?: string }) => {
        assert.equal(err.status, 503)
        assert.equal(err.code, 'OTP_GATEWAY_UNAVAILABLE')
        assert.equal(err.message.includes('secret_msg91_authkey_xyz'), false)
        return true
      },
    )
    assert.equal(timeoutCalls, 1)
  } finally {
    globalThis.fetch = prevFetch
    if (prevKey === undefined) delete process.env.MSG91_AUTH_KEY
    else process.env.MSG91_AUTH_KEY = prevKey
    if (prevTpl === undefined) delete process.env.MSG91_TEMPLATE_ID
    else process.env.MSG91_TEMPLATE_ID = prevTpl
    if (prevSender === undefined) delete process.env.MSG91_SENDER_ID
    else process.env.MSG91_SENDER_ID = prevSender
  }
})

test('Turnstile enforces verification, hostname, action, and single-use replay protection before MSG91', async () => {
  const stub = installInMemoryAuthDbStub()
  const prevFetch = globalThis.fetch
  const prevTsSecret = process.env.TURNSTILE_SECRET_KEY
  const prevTsReq = process.env.TURNSTILE_REQUIRED
  const prevHost = process.env.TURNSTILE_EXPECTED_HOSTNAMES
  const prevAct = process.env.TURNSTILE_EXPECTED_ACTION

  process.env.TURNSTILE_SECRET_KEY = 'ts_secret_test'
  process.env.TURNSTILE_REQUIRED = 'true'
  process.env.TURNSTILE_EXPECTED_HOSTNAMES = 'bloomblossom.in'
  process.env.TURNSTILE_EXPECTED_ACTION = 'otp_send'

  let msg91Called = false
  let siteverifyMode: 'bad' | 'bad-host' | 'bad-action' | 'ok' = 'bad'

  globalThis.fetch = (async (url: string | URL | Request) => {
    const href = String(url)
    if (href.includes('control.msg91.com')) {
      msg91Called = true
    }
    if (siteverifyMode === 'bad') {
      return new Response(JSON.stringify({ success: false }), { status: 200 })
    }
    if (siteverifyMode === 'bad-host') {
      return new Response(JSON.stringify({ success: true, hostname: 'evil.example', action: 'otp_send' }), { status: 200 })
    }
    if (siteverifyMode === 'bad-action') {
      return new Response(JSON.stringify({ success: true, hostname: 'bloomblossom.in', action: 'other' }), { status: 200 })
    }
    return new Response(JSON.stringify({ success: true, hostname: 'bloomblossom.in', action: 'otp_send' }), { status: 200 })
  }) as typeof fetch

  try {
    // 1. Siteverify failure blocks MSG91
    const res = await otpSendPost(
      new Request('https://bloomblossom.in/api/auth/otp/send', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          origin: 'https://bloomblossom.in',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ phone: '9876543210', turnstileToken: 'bad-token' }),
      }),
    )
    assert.equal(res.status, 403)
    assert.equal(msg91Called, false)

    // 2. Hostname & action checks
    siteverifyMode = 'bad-host'
    await assert.rejects(
      () => verifyTurnstileToken('tok_host', '198.51.100.1'),
      (e: Error & { status?: number }) => e.status === 403,
    )
    siteverifyMode = 'bad-action'
    await assert.rejects(
      () => verifyTurnstileToken('tok_act', '198.51.100.1'),
      (e: Error & { status?: number }) => e.status === 403,
    )

    // 3. Valid token consumed once; replay fails
    siteverifyMode = 'ok'
    await verifyTurnstileToken('tok_single_use_123456', '198.51.100.1')
    await assert.rejects(
      () => verifyTurnstileToken('tok_single_use_123456', '198.51.100.1'),
      (e: Error & { code?: string }) => e.code === 'BOT_VERIFICATION_REPLAYED',
    )
  } finally {
    globalThis.fetch = prevFetch
    if (prevTsSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY
    else process.env.TURNSTILE_SECRET_KEY = prevTsSecret
    if (prevTsReq === undefined) delete process.env.TURNSTILE_REQUIRED
    else process.env.TURNSTILE_REQUIRED = prevTsReq
    if (prevHost === undefined) delete process.env.TURNSTILE_EXPECTED_HOSTNAMES
    else process.env.TURNSTILE_EXPECTED_HOSTNAMES = prevHost
    if (prevAct === undefined) delete process.env.TURNSTILE_EXPECTED_ACTION
    else process.env.TURNSTILE_EXPECTED_ACTION = prevAct
    stub.restore()
  }
})

test('Origin/CSRF protection rejects cross-origin and missing-origin POST on all state-changing auth routes', async () => {
  const endpoints = [
    otpSendPost,
    otpResendPost,
    otpVerifyPost,
    googlePendingPost,
    logoutPost,
    logoutAllPost,
    completeProfilePost,
  ]
  for (const handler of endpoints) {
    const cross = await handler(
      new Request('https://bloomblossom.in/api/auth/test', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          origin: 'https://evil.example',
          'Content-Type': 'application/json',
        },
        body: '{}',
      }),
    )
    assert.equal(cross.status, 403)

    const missingOrigin = await handler(
      new Request('https://bloomblossom.in/api/auth/test', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          'Content-Type': 'application/json',
        },
        body: '{}',
      }),
    )
    assert.equal(missingOrigin.status, 403)
  }
})

test('OTP provider enforces limits, voice gate, monthly SMS cap concurrency, atomic lockout & fail-closed DB in prod', async () => {
  const stub = installInMemoryAuthDbStub()
  const prevFetch = globalThis.fetch
  const prevKey = process.env.MSG91_AUTH_KEY
  const prevTpl = process.env.MSG91_TEMPLATE_ID
  const prevSender = process.env.MSG91_SENDER_ID
  const prevNodeEnv = process.env.NODE_ENV
  const prevAdminHash = process.env.ADMIN_PASSWORD_HASH
  const prevCron = process.env.CRON_SECRET
  const prevRzpId = process.env.RAZORPAY_KEY_ID
  const prevRzpSecret = process.env.RAZORPAY_KEY_SECRET
  const prevRzpWebhook = process.env.RAZORPAY_WEBHOOK_SECRET

  process.env.MSG91_AUTH_KEY = 'test_auth_key'
  process.env.MSG91_TEMPLATE_ID = 'tmpl_123'
  process.env.MSG91_SENDER_ID = 'BLMBLS'

  let msg91Mode: 'ok' | 'wrong' | 'expired' = 'ok'
  globalThis.fetch = (async (url: string | URL | Request) => {
    const href = String(url)
    if (href.includes('/otp/verify')) {
      if (msg91Mode === 'ok') {
        return new Response(JSON.stringify({ type: 'success', message: 'OTP verified success' }), { status: 200 })
      }
      if (msg91Mode === 'expired') {
        return new Response(JSON.stringify({ type: 'error', message: 'OTP expired' }), { status: 400 })
      }
      return new Response(JSON.stringify({ type: 'error', message: 'OTP not match' }), { status: 400 })
    }
    return new Response(JSON.stringify({ type: 'success', request_id: 'req_123' }), { status: 200 })
  }) as typeof fetch

  try {
    const provider = new Msg91OtpProvider()
    const phone = '+919876543210'
    const phoneHash = hashIndianPhone(phone)

    // 1. Send OTP succeeds & stores metadata ONLY (never OTP or OTP hash)
    const send1 = await provider.sendOtp({ e164Phone: phone, ip: '198.51.100.10' })
    assert.equal(send1.ok, true)
    assert.equal(send1.cooldownSeconds, 60)
    assert.ok(send1.challengeId)
    const challenge = stub.challenges.get(phoneHash)
    assert.ok(challenge)
    assert.equal('otp' in challenge, false)
    assert.equal('otpHash' in challenge, false)

    // 2. Voice OTP disabled by default -> rejected even before DB/MSG91
    await assert.rejects(
      () => provider.resendOtp({ e164Phone: phone, ip: '198.51.100.10', channel: 'voice' }),
      (err: Error & { code?: string; status?: number }) =>
        err.code === 'VOICE_OTP_DISABLED' && err.status === 403,
    )

    // 3. Resend within 60s blocked
    await assert.rejects(
      () => provider.resendOtp({ e164Phone: phone, ip: '198.51.100.10', channel: 'sms' }),
      (err: Error & { code?: string }) => err.code === 'OTP_COOLDOWN',
    )

    // 4. Concurrent wrong verifies cannot exceed 4 attempts and trigger 15m lockout
    msg91Mode = 'wrong'
    const concurrentWrong = await Promise.allSettled(
      Array.from({ length: 8 }, () => provider.verifyOtp(phone, '999999', '198.51.100.10')),
    )
    assert.equal(concurrentWrong.every((r) => r.status === 'rejected'), true)
    const afterWrong = stub.challenges.get(phoneHash)
    assert.equal(Number(afterWrong?.attempts), 4)
    assert.ok(afterWrong?.lockedUntil)

    // 5. Subsequent verify while locked is rejected cleanly
    msg91Mode = 'ok'
    await assert.rejects(
      () => provider.verifyOtp(phone, '123456', '198.51.100.10'),
      (err: Error & { code?: string; status?: number }) =>
        err.code === 'OTP_LOCKED' && err.status === 429,
    )

    // 6. Expired OTP check
    const phoneExp = '+919811112222'
    await provider.sendOtp({ e164Phone: phoneExp, ip: '198.51.100.11' })
    const expChallenge = stub.challenges.get(hashIndianPhone(phoneExp))!
    expChallenge.expiresAt = new Date(Date.now() - 1000)
    await assert.rejects(
      () => provider.verifyOtp(phoneExp, '123456', '198.51.100.11'),
      (err: Error & { code?: string; status?: number }) =>
        err.code === 'OTP_EXPIRED' && err.status === 400,
    )

    // 7. Concurrent valid verifies -> single-use ensures only 1 succeeds
    const phoneSingle = '+919822223333'
    await provider.sendOtp({ e164Phone: phoneSingle, ip: '198.51.100.12' })
    msg91Mode = 'ok'
    const raceValid = await Promise.allSettled(
      Array.from({ length: 5 }, () => provider.verifyOtp(phoneSingle, '123456', '198.51.100.12')),
    )
    assert.equal(raceValid.filter((r) => r.status === 'fulfilled').length, 1)

    // 8. Per-phone 15m limit (4 max)
    const phoneWindow = '+919833334444'
    for (let i = 0; i < 4; i++) {
      await provider.sendOtp({ e164Phone: phoneWindow, ip: `198.51.100.${20 + i}` })
      const rec = stub.challenges.get(hashIndianPhone(phoneWindow))!
      rec.lastSentAt = new Date(Date.now() - 65_000)
    }
    await assert.rejects(
      () => provider.sendOtp({ e164Phone: phoneWindow, ip: '198.51.100.25' }),
      (err: Error & { code?: string }) => err.code === 'PHONE_RATE_LIMITED',
    )

    // 9. Per-phone daily cap (10 max)
    const phoneDaily = '+919844445555'
    await provider.sendOtp({ e164Phone: phoneDaily, ip: '198.51.100.30' })
    const dailyRec = stub.challenges.get(hashIndianPhone(phoneDaily))!
    dailyRec.lastSentAt = new Date(Date.now() - 65_000)
    dailyRec.sendWindowCount = 0
    dailyRec.sendDailyCount = 10
    await assert.rejects(
      () => provider.sendOtp({ e164Phone: phoneDaily, ip: '198.51.100.31' }),
      (err: Error & { code?: string }) => err.code === 'DAILY_OTP_LIMIT',
    )

    // 10. Per-IP 15m limit (10 max across numbers)
    for (let i = 0; i < 10; i++) {
      await provider.sendOtp({ e164Phone: `+91985555000${i}`, ip: '203.0.113.55' })
    }
    await assert.rejects(
      () => provider.sendOtp({ e164Phone: '+919866667777', ip: '203.0.113.55' }),
      (err: Error & { code?: string; status?: number }) =>
        err.code === 'RATE_LIMITED' && err.status === 429,
    )

    // 11. Atomic monthly SMS cap cannot be exceeded concurrently
    stub.smsQuotas.clear()
    process.env.MSG91_MONTHLY_OTP_CAP = '3'
    const capRace = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) =>
        provider.sendOtp({ e164Phone: `+91987777000${i}`, ip: `203.0.113.${70 + i}` }),
      ),
    )
    assert.equal(capRace.filter((r) => r.status === 'fulfilled').length, 3)
    const capRejects = capRace.filter((r) => r.status === 'rejected') as PromiseRejectedResult[]
    assert.equal(
      capRejects.every((r) => (r.reason as { code?: string })?.code === 'SMS_MONTHLY_CAP_REACHED'),
      true,
    )

      // 12. Production fail-closed rate limit when DB unavailable
      ; (process.env as AnyRecord).NODE_ENV = 'production'
    process.env.TURNSTILE_SECRET_KEY = 'ts_prod'
    process.env.ADMIN_PASSWORD_HASH = `$2b$10$${'a'.repeat(53)}`
    process.env.CRON_SECRET = 'c'.repeat(32)
    process.env.RAZORPAY_KEY_ID = 'rzp_live_test'
    process.env.RAZORPAY_KEY_SECRET = 'rzp_secret_prod'
    process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_prod'
    delete process.env.MONGODB_URI
    await assert.rejects(
      () => provider.sendOtp({ e164Phone: '+919888880001', ip: '203.0.113.99' }),
      (err: Error & { status?: number }) =>
        err.status === 503,
    )
  } finally {
    globalThis.fetch = prevFetch
      ; (process.env as AnyRecord).NODE_ENV = prevNodeEnv
    delete process.env.TURNSTILE_SECRET_KEY
    if (prevKey === undefined) delete process.env.MSG91_AUTH_KEY
    else process.env.MSG91_AUTH_KEY = prevKey
    if (prevTpl === undefined) delete process.env.MSG91_TEMPLATE_ID
    else process.env.MSG91_TEMPLATE_ID = prevTpl
    if (prevSender === undefined) delete process.env.MSG91_SENDER_ID
    else process.env.MSG91_SENDER_ID = prevSender
    if (prevAdminHash === undefined) delete process.env.ADMIN_PASSWORD_HASH
    else process.env.ADMIN_PASSWORD_HASH = prevAdminHash
    if (prevCron === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = prevCron
    if (prevRzpId === undefined) delete process.env.RAZORPAY_KEY_ID
    else process.env.RAZORPAY_KEY_ID = prevRzpId
    if (prevRzpSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET
    else process.env.RAZORPAY_KEY_SECRET = prevRzpSecret
    if (prevRzpWebhook === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET
    else process.env.RAZORPAY_WEBHOOK_SECRET = prevRzpWebhook
    stub.restore()
  }
})

test('Checkout/Razorpay block unverified phone and incomplete profile; name-only completion unlocks & logout-all revokes', async () => {
  const stub = installInMemoryAuthDbStub()
  try {
    const uid = 'usr_test_1'
    const phone = '+919876500001'
    await UserModel.create({
      uid,
      phone,
      phoneKey: hashIndianPhone(phone),
      phoneVerified: true,
      isProfileComplete: false,
      status: 'active',
      sessionVersion: 1,
      tokenVersion: 1,
    })

    const secret = resolveSigningSecret(
      ['CUSTOMER_SESSION_SECRET', 'SESSION_SECRET'],
      getRuntimeDevSecret('customer'),
      'customer',
    )

    // 1. Google-first session (phoneVerified=false in DB and/or token) can access account,
    // but checkout & Razorpay routes enforce 403 PHONE_NOT_VERIFIED
    await UserModel.updateOne({ uid }, { $set: { phoneVerified: false, isProfileComplete: true } })
    const unverifiedCookie = encodeSignedToken(
      'customer',
      { uid, phone: null, phoneVerified: false, isProfileComplete: true, sessionVersion: 1, tokenVersion: 1 },
      3600,
      secret,
    )
    const unvSession = await getCustomerSession(
      new Request('https://bloomblossom.in/api/customer/profile', {
        headers: { cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(unverifiedCookie)}` },
      }),
    )
    assert.equal(unvSession?.uid, uid)
    assert.equal(unvSession?.phoneVerified, false)

    const chkUnv = await checkoutPost(
      new Request('https://bloomblossom.in/api/checkout', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          origin: 'https://bloomblossom.in',
          'Content-Type': 'application/json',
          cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(unverifiedCookie)}`,
        },
        body: '{}',
      }),
    )
    assert.equal(chkUnv.status, 403)
    assert.equal((await chkUnv.json()).code, 'PHONE_NOT_VERIFIED')

    // And even if an older token claims phoneVerified=true while DB has phoneVerified=false,
    // DB remains authoritative and blocks checkout with 403 PHONE_NOT_VERIFIED
    const validClaimsUnverifiedDb = encodeSignedToken(
      'customer',
      { uid, phone, phoneVerified: true, isProfileComplete: true, sessionVersion: 1, tokenVersion: 1 },
      3600,
      secret,
    )
    const chkDbUnv = await checkoutPost(
      new Request('https://bloomblossom.in/api/checkout', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          origin: 'https://bloomblossom.in',
          'Content-Type': 'application/json',
          cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(validClaimsUnverifiedDb)}`,
        },
        body: '{}',
      }),
    )
    assert.equal(chkDbUnv.status, 403)
    assert.equal((await chkDbUnv.json()).code, 'PHONE_NOT_VERIFIED')
    await UserModel.updateOne({ uid }, { $set: { phoneVerified: true, isProfileComplete: false } })

    // 2. Phone-verified but incomplete profile blocked on checkout, order, verify
    const incompleteCookie = encodeSignedToken(
      'customer',
      { uid, phone, phoneVerified: true, isProfileComplete: false, sessionVersion: 1, tokenVersion: 1 },
      3600,
      secret,
    )
    const headers = {
      host: 'bloomblossom.in',
      origin: 'https://bloomblossom.in',
      'Content-Type': 'application/json',
      cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(incompleteCookie)}`,
    }

    const chk = await checkoutPost(new Request('https://bloomblossom.in/api/checkout', { method: 'POST', headers, body: '{}' }))
    assert.equal(chk.status, 403)
    assert.equal((await chk.json()).code, 'PROFILE_INCOMPLETE')

    const rzpOrd = await rzpOrderPost(new Request('https://bloomblossom.in/api/payments/razorpay/order', { method: 'POST', headers, body: '{}' }))
    assert.equal(rzpOrd.status, 403)
    assert.equal((await rzpOrd.json()).code, 'PROFILE_INCOMPLETE')

    const rzpVer = await rzpVerifyPost(new Request('https://bloomblossom.in/api/payments/razorpay/verify', { method: 'POST', headers, body: '{}' }))
    assert.equal(rzpVer.status, 403)
    assert.equal((await rzpVer.json()).code, 'PROFILE_INCOMPLETE')

    // 3. Name-only profile completion (no address yet) marks isProfileComplete=true cleanly
    const completed = await completeCustomerProfile(uid, phone, { firstName: 'Ayesha' })
    assert.equal(completed.isProfileComplete, true)
    assert.equal(completed.addresses.length, 0)

    const completeCookie = await createCustomerSession({
      uid,
      phone,
      name: 'Ayesha',
      phoneVerified: true,
      isProfileComplete: true,
      sessionVersion: 1,
      tokenVersion: 1,
    })
    const authedReq = new Request('https://bloomblossom.in/api/customer/profile', {
      headers: { cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(completeCookie)}` },
    })
    const activeSession = await getCustomerSession(authedReq)
    assert.equal(activeSession?.uid, uid)
    assert.equal(activeSession?.phoneVerified, true)
    assert.equal(activeSession?.isProfileComplete, true)

    // 4. Logout-all bumps sessionVersion & tokenVersion + revokes existing session immediately
    await logoutAllCustomerSessions(uid, '198.51.100.88')
    assert.equal(await getCustomerSession(authedReq), null)
  } finally {
    stub.restore()
  }
})

test('Google OIDC PKCE + real JOSE RSA JWT validation + single canonical identity linking (Flows A-E, conflicts, blocks, masking)', async () => {
  const stub = installInMemoryAuthDbStub()
  const prevFetch = globalThis.fetch
  const prevGoogleClient = process.env.GOOGLE_CLIENT_ID
  const prevGoogleSecret = process.env.GOOGLE_CLIENT_SECRET
  const prevGoogleRedirect = process.env.GOOGLE_REDIRECT_URI
  const prevKey = process.env.MSG91_AUTH_KEY
  const prevTpl = process.env.MSG91_TEMPLATE_ID
  const prevSender = process.env.MSG91_SENDER_ID

  process.env.GOOGLE_CLIENT_ID = 'google_client_test_id'
  process.env.GOOGLE_CLIENT_SECRET = 'google_client_test_secret'
  process.env.GOOGLE_REDIRECT_URI = 'https://bloomblossom.in/api/auth/google/callback'
  process.env.MSG91_AUTH_KEY = 'msg91_secret_value_should_never_log'
  process.env.MSG91_TEMPLATE_ID = 'tmpl_123'
  process.env.MSG91_SENDER_ID = 'BLMBLS'

  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = await exportJWK(publicKey)
  jwk.kid = 'test-google-kid'
  jwk.alg = 'RS256'
  const jwks = createLocalJWKSet({ keys: [jwk] })

  const { publicKey: roguePub, privateKey: roguePriv } = await generateKeyPair('RS256')
  const rogueJwk = await exportJWK(roguePub)
  rogueJwk.kid = 'rogue-kid'

  async function signGoogleIdToken(
    claims: Record<string, unknown>,
    opts?: { key?: CryptoKey; issuer?: string; audience?: string; exp?: string },
  ): Promise<string> {
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: 'test-google-kid' })
      .setIssuer(opts?.issuer ?? 'https://accounts.google.com')
      .setAudience(opts?.audience ?? 'google_client_test_id')
      .setIssuedAt()
      .setExpirationTime(opts?.exp ?? '5m')
      .sign(opts?.key ?? privateKey)
  }

  let nextIdToken = ''
  const mockFetch = (async (url: string | URL | Request) => {
    const href = String(url)
    if (href.includes('.well-known/openid-configuration')) {
      return new Response(
        JSON.stringify({
          authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
          token_endpoint: 'https://oauth2.googleapis.com/token',
          jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
        }),
        { status: 200 },
      )
    }
    if (href.includes('oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ id_token: nextIdToken }), { status: 200 })
    }
    return new Response(JSON.stringify({ type: 'success', request_id: 'req_oidc_test' }), { status: 200 })
  }) as typeof fetch
  globalThis.fetch = mockFetch

  try {
    // 1. /api/auth/google/start creates OAuthTransaction + PKCE S256 + sanitizes returnTo
    const startRes = await googleStartGet(
      new Request('https://bloomblossom.in/api/auth/google/start?returnTo=//evil.com', {
        headers: { host: 'bloomblossom.in' },
      }),
    )
    assert.equal(startRes.status, 307)
    const loc = new URL(startRes.headers.get('location')!)
    assert.equal(loc.origin, 'https://accounts.google.com')
    assert.equal(loc.searchParams.get('code_challenge_method'), 'S256')
    const state1 = loc.searchParams.get('state')!
    const nonce1 = loc.searchParams.get('nonce')!
    const setCookieHeader = startRes.headers.get('set-cookie') || ''
    assert.equal(setCookieHeader.includes('bb_oauth_tx='), true)

    // Extract tx cookie value cleanly
    const txCookie1 = setCookieHeader.split(';')[0].split('=')[1]
    assert.ok(txCookie1)

    // Wrong state rejected before token exchange
    await assert.rejects(
      () =>
        completeGoogleOAuthCallback({
          txCookieToken: decodeURIComponent(txCookie1),
          code: 'code_123',
          state: 'tampered_state',
          fetchImpl: mockFetch,
          jwksOverride: jwks,
        }),
      (e: Error & { code?: string }) => e.code === 'OAUTH_INVALID_TRANSACTION',
    )

    // Valid callback verifies RSA signature, iss, aud, nonce, email_verified, and returns sub+email (sanitized returnTo=/account)
    nextIdToken = await signGoogleIdToken({
      sub: 'g_sub_100',
      email: 'priya@example.com',
      email_verified: true,
      nonce: nonce1,
      azp: 'google_client_test_id',
    })
    const callbackOk = await completeGoogleOAuthCallback({
      txCookieToken: decodeURIComponent(txCookie1),
      code: 'code_123',
      state: state1,
      fetchImpl: mockFetch,
      jwksOverride: jwks,
    })
    assert.equal(callbackOk.googleSub, 'g_sub_100')
    assert.equal(callbackOk.googleEmail, 'priya@example.com')
    assert.equal(callbackOk.returnTo, '/account')

    // Replay of SAME OAuth callback rejected (one-time consume)
    await assert.rejects(
      () =>
        completeGoogleOAuthCallback({
          txCookieToken: decodeURIComponent(txCookie1),
          code: 'code_123',
          state: state1,
          fetchImpl: mockFetch,
          jwksOverride: jwks,
        }),
      (e: Error & { code?: string }) => e.code === 'OAUTH_INVALID_TRANSACTION',
    )

    // 2. Reject invalid JWT signature, wrong issuer, wrong audience, expired, email_verified=false, bad azp, nonce mismatch
    const jwtRejectCases: Array<() => Promise<string>> = [
      () =>
        signGoogleIdToken(
          { sub: 'g_x', email: 'a@b.com', email_verified: true, nonce: 'n_test' },
          { key: roguePriv },
        ),
      () =>
        signGoogleIdToken(
          { sub: 'g_x', email: 'a@b.com', email_verified: true, nonce: 'n_test' },
          { issuer: 'https://evil.example' },
        ),
      () =>
        signGoogleIdToken(
          { sub: 'g_x', email: 'a@b.com', email_verified: true, nonce: 'n_test' },
          { audience: 'wrong_client_id' },
        ),
      () =>
        signGoogleIdToken(
          { sub: 'g_x', email: 'a@b.com', email_verified: true, nonce: 'n_test' },
          { exp: '-5m' },
        ),
      () =>
        signGoogleIdToken({
          sub: 'g_x',
          email: 'a@b.com',
          email_verified: false,
          nonce: 'n_test',
        }),
      () =>
        signGoogleIdToken({
          sub: 'g_x',
          email: 'a@b.com',
          email_verified: true,
          nonce: 'n_test',
          azp: 'another_client',
        }),
      () =>
        signGoogleIdToken({
          sub: 'g_x',
          email: 'a@b.com',
          email_verified: true,
          nonce: 'wrong_nonce',
        }),
    ]

    for (const makeBadToken of jwtRejectCases) {
      const tx = await startGoogleOAuthTransaction({ returnTo: '/checkout', fetchImpl: mockFetch })
      const txUrl = new URL(tx.authorizeUrl)
      const st = txUrl.searchParams.get('state')!
      // Inject matching nonce onto raw claim ONLY for non-nonce cases; build a fixed nonce tx record directly for test determinism
      const txRecord = Array.from(stub.oauthTxs.values()).pop()!
      const badTok = await makeBadToken()
      // Match tx.nonceHash only if claim had 'n_test' and we are NOT testing nonce mismatch
      const decodedPayload = JSON.parse(Buffer.from(badTok.split('.')[1], 'base64url').toString())
      if (decodedPayload.nonce === 'n_test') {
        const { createHash } = await import('crypto')
        txRecord.nonceHash = createHash('sha256').update('n_test').digest('hex')
      }
      nextIdToken = badTok
      await assert.rejects(
        () =>
          completeGoogleOAuthCallback({
            txCookieToken: tx.txCookieToken,
            code: 'code_bad',
            state: st,
            fetchImpl: mockFetch,
            jwksOverride: jwks,
          }),
        (e: Error & { status?: number }) => e.status === 401,
      )
    }

    // 3. Flow D: Existing email-only account does NOT auto-link; links cleanly when same verified phone completes OTP
    const existingPhone = '+919870001111'
    const existingUid = 'usr_existing_priya_1'
    await UserModel.create({
      uid: existingUid,
      phone: existingPhone,
      phoneKey: hashIndianPhone(existingPhone),
      phoneVerified: true,
      name: 'Priya Sharma',
      firstName: 'Priya',
      email: 'priya-personal@example.com',
      isProfileComplete: true,
      status: 'active',
      sessionVersion: 1,
      tokenVersion: 1,
    })

    // First-time Google sign-in MUST NOT log in just because email exists
    const returningCheckBeforeLink = await resolveReturningGoogleUser({
      googleSub: 'g_sub_priya_99',
      googleEmail: 'priya-personal@example.com',
    })
    assert.equal(returningCheckBeforeLink.linked, false)

    // Create pending cookie (Flow D step 1 - no user session!)
    const { cookieToken: pendingTokD } = await createPendingGoogleLinkToken({
      googleSub: 'g_sub_priya_99',
      googleEmail: 'priya@gmail.com',
    })
    const pendingRes = await googlePendingGet(
      new Request('https://bloomblossom.in/api/auth/google/pending', {
        headers: { cookie: `${PENDING_GOOGLE_LINK_COOKIE_NAME}=${encodeURIComponent(pendingTokD)}` },
      }),
    )
    assert.equal(pendingRes.status, 200)
    const pendingBody = await pendingRes.json()
    assert.equal(pendingBody.hasPendingLink, true)
    assert.equal(pendingBody.maskedEmail.includes('priya@'), false)

    // Send OTP + Verify OTP with pending cookie -> links existing user, keeps UID & existing email!
    const otpProv = new Msg91OtpProvider()
    await otpProv.sendOtp({ e164Phone: existingPhone, ip: '198.51.100.40', purpose: 'google-link' })
    const verifyResD = await otpVerifyPost(
      new Request('https://bloomblossom.in/api/auth/otp/verify', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          origin: 'https://bloomblossom.in',
          'Content-Type': 'application/json',
          cookie: `${PENDING_GOOGLE_LINK_COOKIE_NAME}=${encodeURIComponent(pendingTokD)}`,
        },
        body: JSON.stringify({ phone: existingPhone, otp: '123456' }),
      }),
    )
    assert.equal(verifyResD.status, 200)
    const bodyD = await verifyResD.json()
    assert.equal(bodyD.user.uid, existingUid)
    assert.equal(bodyD.googleLinked, true)
    assert.equal(stub.users.get(existingUid)?.email, 'priya-personal@example.com')
    assert.equal(stub.users.get(existingUid)?.googleSub, 'g_sub_priya_99')

    // Replaying tampered or already-consumed pending token rejected cleanly
    assert.equal(await verifyPendingGoogleLinkToken(`${pendingTokD}tampered`), null)
    assert.equal(await verifyPendingGoogleLinkToken(pendingTokD), null)

    // 4. Flow C: Returning linked Google user logs in directly without SMS
    const retGoogle = await resolveReturningGoogleUser({
      googleSub: 'g_sub_priya_99',
      googleEmail: 'priya@gmail.com',
    })
    assert.equal(retGoogle.linked, true)
    if (retGoogle.linked) {
      assert.equal(retGoogle.user.uid, existingUid)
    }

    // 5. Flow E: First-time Google + brand-new phone creates ONE permanent user with both phoneKey and googleSub
    const newGooglePhone = '+919870002222'
    const { cookieToken: pendingTokE } = await createPendingGoogleLinkToken({
      googleSub: 'g_sub_new_user_55',
      googleEmail: 'newbuyer@gmail.com',
    })
    await otpProv.sendOtp({ e164Phone: newGooglePhone, ip: '198.51.100.41', purpose: 'google-link' })
    const verifyResE = await otpVerifyPost(
      new Request('https://bloomblossom.in/api/auth/otp/verify', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          origin: 'https://bloomblossom.in',
          'Content-Type': 'application/json',
          cookie: `${PENDING_GOOGLE_LINK_COOKIE_NAME}=${encodeURIComponent(pendingTokE)}`,
        },
        body: JSON.stringify({ phone: newGooglePhone, otp: '123456' }),
      }),
    )
    assert.equal(verifyResE.status, 200)
    const bodyE = await verifyResE.json()
    assert.equal(bodyE.needsProfileCompletion, true)
    assert.equal(bodyE.googleLinked, true)
    const newUidE = bodyE.user.uid as string
    assert.equal(stub.users.get(newUidE)?.googleSub, 'g_sub_new_user_55')

    // Subsequent Phone OTP for newGooglePhone returns the SAME UID
    const phoneOnlySameUser = await resolveVerifiedPhoneIdentity({
      e164Phone: newGooglePhone,
      ip: '198.51.100.42',
    })
    assert.equal(phoneOnlySameUser.uid, newUidE)

    // 6. Conflict protection (409 GOOGLE_LINK_CONFLICT): linking g_sub_priya_99 onto newGooglePhone rejects cleanly
    const { cookieToken: conflictTok } = await createPendingGoogleLinkToken({
      googleSub: 'g_sub_priya_99',
      googleEmail: 'priya@gmail.com',
    })
    const conflictClaim = await verifyPendingGoogleLinkToken(conflictTok)
    await assert.rejects(
      () =>
        resolveVerifiedPhoneIdentity({
          e164Phone: newGooglePhone,
          pendingGoogleLink: conflictClaim,
          ip: '198.51.100.43',
        }),
      (e: Error & { code?: string; status?: number }) =>
        e.code === 'GOOGLE_LINK_CONFLICT' && e.status === 409,
    )
    // Neither account overwritten
    assert.equal(stub.users.get(newUidE)?.googleSub, 'g_sub_new_user_55')
    assert.equal(stub.users.get(existingUid)?.googleSub, 'g_sub_priya_99')
    assert.equal(stub.auditLogs.some((a) => a.event === 'google_link_conflict'), true)

    // 7. Blocked customer rejected in both Google returning flow & OTP flow
    await UserModel.updateOne({ uid: existingUid }, { $set: { status: 'blocked', isBlocked: true } })
    await assert.rejects(
      () => resolveReturningGoogleUser({ googleSub: 'g_sub_priya_99', googleEmail: 'priya@gmail.com' }),
      (e: Error & { code?: string; status?: number }) => e.code === 'ACCOUNT_BLOCKED' && e.status === 403,
    )
    await assert.rejects(
      () => resolveVerifiedPhoneIdentity({ e164Phone: existingPhone, ip: '198.51.100.44' }),
      (e: Error & { code?: string; status?: number }) => e.code === 'ACCOUNT_BLOCKED' && e.status === 403,
    )

    // 8. Concurrent E11000 user creation preserves single UID
    const racePhone = '+919870003333'
    const [r1, r2] = await Promise.all([
      resolveVerifiedPhoneIdentity({ e164Phone: racePhone, ip: '198.51.100.45' }),
      resolveVerifiedPhoneIdentity({ e164Phone: racePhone, ip: '198.51.100.46' }),
    ])
    assert.equal(r1.uid, r2.uid)

    // 9. Audit logs never contain raw OTP, secrets, unmasked phone, or unmasked email
    const serializedAudit = JSON.stringify(stub.auditLogs)
    assert.equal(serializedAudit.includes('123456'), false)
    assert.equal(serializedAudit.includes('msg91_secret_value_should_never_log'), false)
    assert.equal(serializedAudit.includes('9870001111'), false)
    assert.equal(serializedAudit.includes('priya@gmail.com'), false)
    assert.equal(serializedAudit.includes(process.env.PHONE_HMAC_SECRET!), false)
    assert.equal(serializedAudit.includes(process.env.CUSTOMER_SESSION_SECRET!), false)
  } finally {
    globalThis.fetch = prevFetch
    if (prevGoogleClient === undefined) delete process.env.GOOGLE_CLIENT_ID
    else process.env.GOOGLE_CLIENT_ID = prevGoogleClient
    if (prevGoogleSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET
    else process.env.GOOGLE_CLIENT_SECRET = prevGoogleSecret
    if (prevGoogleRedirect === undefined) delete process.env.GOOGLE_REDIRECT_URI
    else process.env.GOOGLE_REDIRECT_URI = prevGoogleRedirect
    if (prevKey === undefined) delete process.env.MSG91_AUTH_KEY
    else process.env.MSG91_AUTH_KEY = prevKey
    if (prevTpl === undefined) delete process.env.MSG91_TEMPLATE_ID
    else process.env.MSG91_TEMPLATE_ID = prevTpl
    if (prevSender === undefined) delete process.env.MSG91_SENDER_ID
    else process.env.MSG91_SENDER_ID = prevSender
    stub.restore()
  }
})

test('Google callback route sets no bb_customer session for unknown Google user & returns redirect cleanly', async () => {
  const stub = installInMemoryAuthDbStub()
  const prevFetch = globalThis.fetch
  const prevErr = process.env.NODE_ENV
  const prevApp = process.env.NEXT_PUBLIC_APP_URL
  process.env.NEXT_PUBLIC_APP_URL = 'https://bloomblossom.in'

  try {
    const res = await googleCallbackGet(
      new Request('https://bloomblossom.in/api/auth/google/callback?error=access_denied', {
        headers: { host: 'bloomblossom.in' },
      }),
    )
    assert.equal(res.status, 307)
    assert.equal((res.headers.get('set-cookie') || '').includes('bb_customer='), false)
  } finally {
    globalThis.fetch = prevFetch
      ; (process.env as AnyRecord).NODE_ENV = prevErr
    if (prevApp === undefined) delete process.env.NEXT_PUBLIC_APP_URL
    else process.env.NEXT_PUBLIC_APP_URL = prevApp
    stub.restore()
  }
})

test('Google-first signup logs in immediately, enforces one-time OTP before checkout, merges safely, and enforces OTP on phone change', async () => {
  const stub = installInMemoryAuthDbStub()
  const prevFetch = globalThis.fetch
  const prevKey = process.env.MSG91_AUTH_KEY
  const prevTpl = process.env.MSG91_TEMPLATE_ID
  const prevSender = process.env.MSG91_SENDER_ID

  process.env.MSG91_AUTH_KEY = 'msg91_test_google_first'
  process.env.MSG91_TEMPLATE_ID = 'tmpl_google_first'
  process.env.MSG91_SENDER_ID = 'BLMBLS'

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ type: 'success', request_id: 'req_gf_1' }), { status: 200 })) as typeof fetch

  try {
    // 1. New customer signs in via Google directly without phone OTP upfront
    const gUser1 = await resolveGoogleSignInIdentity({
      googleSub: 'g_first_sub_1',
      googleEmail: 'meera.google@gmail.com',
      googleName: 'Meera Kapoor',
      ip: '198.51.100.60',
    })
    assert.equal(gUser1.isNewUser, true)
    assert.equal(gUser1.phoneVerified, false)
    assert.equal(gUser1.phone, '')
    assert.equal(gUser1.email, 'meera.google@gmail.com')
    assert.equal(gUser1.isProfileComplete, true)

    // Returning Google sign-in before verifying phone stays on same UID without asking OTP
    const gUser1Repeat = await resolveGoogleSignInIdentity({
      googleSub: 'g_first_sub_1',
      googleEmail: 'meera.google@gmail.com',
      googleName: 'Meera Kapoor',
      ip: '198.51.100.61',
    })
    assert.equal(gUser1Repeat.isNewUser, false)
    assert.equal(gUser1Repeat.uid, gUser1.uid)
    assert.equal(gUser1Repeat.phoneVerified, false)

    // 2. Session allows /account/profile access, but checkout & Razorpay block with 403 PHONE_NOT_VERIFIED
    const unverifiedTok = await createCustomerSession({
      uid: gUser1.uid,
      phone: null,
      email: gUser1.email,
      name: gUser1.name,
      phoneVerified: false,
      isProfileComplete: true,
      sessionVersion: 1,
      tokenVersion: 1,
    })
    const chkBlocked = await checkoutPost(
      new Request('https://bloomblossom.in/api/checkout', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          origin: 'https://bloomblossom.in',
          'Content-Type': 'application/json',
          cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(unverifiedTok)}`,
        },
        body: '{}',
      }),
    )
    assert.equal(chkBlocked.status, 403)
    assert.equal((await chkBlocked.json()).code, 'PHONE_NOT_VERIFIED')

    // 3. One-time OTP verification while logged in verifies & attaches +919870004444 to gUser1.uid
    const otpProv = new Msg91OtpProvider()
    await otpProv.sendOtp({ e164Phone: '+919870004444', ip: '198.51.100.62' })
    const otpVerifyRes = await otpVerifyPost(
      new Request('https://bloomblossom.in/api/auth/otp/verify', {
        method: 'POST',
        headers: {
          host: 'bloomblossom.in',
          origin: 'https://bloomblossom.in',
          'Content-Type': 'application/json',
          cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(unverifiedTok)}`,
        },
        body: JSON.stringify({ phone: '+919870004444', otp: '123456' }),
      }),
    )
    assert.equal(otpVerifyRes.status, 200)
    const verifyBody = await otpVerifyRes.json()
    assert.equal(verifyBody.user.uid, gUser1.uid)
    assert.equal(verifyBody.user.phone, '+919870004444')
    assert.equal(verifyBody.phoneVerified, true)

    // Subsequent returning Google sign-in stays verified (no OTP required again!)
    const gUser1AfterOtp = await resolveGoogleSignInIdentity({
      googleSub: 'g_first_sub_1',
      googleEmail: 'meera.google@gmail.com',
      ip: '198.51.100.63',
    })
    assert.equal(gUser1AfterOtp.uid, gUser1.uid)
    assert.equal(gUser1AfterOtp.phoneVerified, true)
    assert.equal(gUser1AfterOtp.phone, '+919870004444')

    // 4. Existing phone-only user + unverified Google shell merge onto canonical phone UID cleanly
    await UserModel.create({
      uid: 'usr_existing_phone_55',
      phone: '+919870005555',
      phoneKey: hashIndianPhone('+919870005555'),
      phoneVerified: true,
      name: 'Existing Phone Buyer',
      firstName: 'Existing',
      isProfileComplete: true,
      status: 'active',
      sessionVersion: 1,
      tokenVersion: 1,
    })
    const shellGoogle = await resolveGoogleSignInIdentity({
      googleSub: 'g_shell_sub_2',
      googleEmail: 'shell@gmail.com',
      googleName: 'Shell Buyer',
      ip: '198.51.100.64',
    })
    assert.equal(shellGoogle.phoneVerified, false)
    const mergedIdentity = await resolveVerifiedPhoneIdentity({
      e164Phone: '+919870005555',
      signedInUid: shellGoogle.uid,
      ip: '198.51.100.65',
    })
    assert.equal(mergedIdentity.uid, 'usr_existing_phone_55')
    assert.equal(mergedIdentity.phoneVerified, true)
    assert.equal(stub.users.get('usr_existing_phone_55')?.googleSub, 'g_shell_sub_2')
    assert.equal(stub.users.get(shellGoogle.uid)?.status, 'deleted')
    assert.equal(stub.users.get(shellGoogle.uid)?.googleSub, undefined)

    // 5. Verified customer changing mobile number: rejects if number owned by another UID (409 PHONE_IN_USE), succeeds if unclaimed
    await assert.rejects(
      () =>
        resolveVerifiedPhoneIdentity({
          e164Phone: '+919870005555',
          signedInUid: gUser1.uid,
          ip: '198.51.100.66',
        }),
      (e: Error & { code?: string; status?: number }) =>
        e.code === 'PHONE_IN_USE' && e.status === 409,
    )
    const changedIdentity = await resolveVerifiedPhoneIdentity({
      e164Phone: '+919870006666',
      signedInUid: gUser1.uid,
      ip: '198.51.100.67',
    })
    assert.equal(changedIdentity.uid, gUser1.uid)
    assert.equal(changedIdentity.phone, '+919870006666')
    assert.equal(changedIdentity.phoneVerified, true)
  } finally {
    globalThis.fetch = prevFetch
    if (prevKey === undefined) delete process.env.MSG91_AUTH_KEY
    else process.env.MSG91_AUTH_KEY = prevKey
    if (prevTpl === undefined) delete process.env.MSG91_TEMPLATE_ID
    else process.env.MSG91_TEMPLATE_ID = prevTpl
    if (prevSender === undefined) delete process.env.MSG91_SENDER_ID
    else process.env.MSG91_SENDER_ID = prevSender
    stub.restore()
  }
})

test('ALLOW_DEMO_AUTH cannot bypass customer auth in production and missing prod auth env fails fast', () => {
  const prevEnv = process.env.NODE_ENV
  const prevDemo = process.env.ALLOW_DEMO_AUTH
  try {
    ; (process.env as Record<string, string | undefined>).NODE_ENV = 'production'
    process.env.ALLOW_DEMO_AUTH = 'true'
    assert.throws(() => assertProductionAuthEnv(), /ALLOW_DEMO_AUTH/i)
  } finally {
    ; (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv
    if (prevDemo === undefined) delete process.env.ALLOW_DEMO_AUTH
    else process.env.ALLOW_DEMO_AUTH = prevDemo
  }
})

test('Unverified Email shell merges onto Google+Phone user, admin tokenVersion revokes sessions, and customer order filter blocks recycled-phone IDOR', async () => {
  const stub = installInMemoryAuthDbStub()
  const origAdminFind = AdminUserModel.findOne
  const origOrderFind = OrderModel.find
  try {
    // 1. Existing Google+Phone user + unverified Email shell verifying the same phone merge onto Google+Phone UID
    await UserModel.create({
      uid: 'usr_google_phone_77',
      googleSub: 'g_canonical_77',
      googleEmail: 'maya.google@example.com',
      phone: '+919870007777',
      phoneKey: hashIndianPhone('+919870007777'),
      phoneVerified: true,
      name: 'Maya Kapoor',
      firstName: 'Maya',
      isProfileComplete: true,
      status: 'active',
      sessionVersion: 1,
      tokenVersion: 1,
    })
    await UserModel.create({
      uid: 'usr_email_shell_77',
      authEmail: 'maya.alt@example.com',
      email: 'maya.alt@example.com',
      emailVerified: true,
      passwordHash: '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
      phoneVerified: false,
      name: 'Maya Alt',
      firstName: 'Maya',
      isProfileComplete: true,
      status: 'active',
      sessionVersion: 1,
      tokenVersion: 1,
    })
    const merged = await resolveVerifiedPhoneIdentity({
      e164Phone: '+919870007777',
      signedInUid: 'usr_email_shell_77',
      ip: '198.51.100.77',
    })
    assert.equal(merged.uid, 'usr_google_phone_77')
    assert.equal(stub.users.get('usr_google_phone_77')?.googleSub, 'g_canonical_77')
    assert.equal(stub.users.get('usr_google_phone_77')?.authEmail, 'maya.alt@example.com')
    assert.equal(stub.users.get('usr_email_shell_77')?.status, 'deleted')

    // 2. Admin tokenVersion invalidation: bumping tokenVersion rejects previously issued session token
    let adminVersion = 1
    ;(AdminUserModel as unknown as AnyRecord).findOne = () => ({
      select: () => ({
        lean: async () => ({
          _id: 'admin_1',
          username: 'ops_manager',
          role: 'admin',
          active: true,
          tokenVersion: adminVersion,
        }),
      }),
    })
    const token = encodeAdminToken({
      adminId: 'ops_manager',
      adminRole: 'admin',
      tokenVersion: 1,
    })
    const validSession = await getAdminSession(
      new Request('https://bloomblossom.in/api/admin/overview', {
        headers: { cookie: `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}` },
      }),
    )
    assert.equal(validSession?.adminId, 'ops_manager')
    adminVersion = 2
    const revokedSession = await getAdminSession(
      new Request('https://bloomblossom.in/api/admin/overview', {
        headers: { cookie: `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}` },
      }),
    )
    assert.equal(revokedSession, null)

    // 3. Order query filter excludes orders stamped with a different customer.uid even if phone matches
    let capturedOrderFilter: AnyRecord | null = null
    ;(OrderModel as unknown as AnyRecord).find = (filter: AnyRecord) => {
      capturedOrderFilter = filter
      return {
        select: () => ({
          sort: () => ({
            limit: () => ({
              lean: async () => [],
            }),
          }),
        }),
      }
    }
    await getOrdersByCustomer('usr_new_owner_99', '+919870007777')
    assert.ok(capturedOrderFilter && '$or' in capturedOrderFilter)
    const branches = (capturedOrderFilter as { $or: Array<Record<string, unknown>> }).$or
    assert.equal(branches.some((b) => b['customer.uid'] === 'usr_new_owner_99'), true)
    const phoneBranches = branches.filter((b) => !('customer.uid' in b && b['customer.uid'] === 'usr_new_owner_99'))
    assert.ok(phoneBranches.length > 0)
    for (const pb of phoneBranches) {
      const uidCond = pb['customer.uid'] as AnyRecord | undefined
      assert.ok(
        uidCond && ('$in' in uidCond || uidCond.$exists === false),
        'Phone fallback branch must only match orders without an existing customer.uid',
      )
    }
  } finally {
    AdminUserModel.findOne = origAdminFind
    OrderModel.find = origOrderFind
    stub.restore()
  }
})
