import test from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import {
  AuthAuditLogModel,
  CartModel,
  EmailOtpChallengeModel,
  OtpChallengeModel,
  RateLimitModel,
  RevokedSubjectModel,
  RevokedTokenModel,
  SmsMonthlyQuotaModel,
  UserModel,
  WishlistModel,
} from '../src/backend/database/models'
import { sendResendOtpEmail } from '../src/backend/auth/resend'
import { getCustomerSession, CUSTOMER_COOKIE_NAME } from '../src/backend/auth/customer-auth'
import { hashIndianPhone } from '../src/backend/auth/otp-provider'
import {
  handleEmailForgotPassword as emailForgotPost,
  handleEmailLogin as emailLoginPost,
  handleEmailResend as emailResendPost,
  handleEmailResetPassword as emailResetPost,
  handleEmailSignup as emailSignupPost,
  handleEmailVerifySignup as emailVerifySignupPost,
  handleOtpSend as otpSendPost,
  handleOtpVerify as otpVerifyPost,
} from '../src/backend/routes/auth'
import { handleCheckoutPost as checkoutPost } from '../src/backend/routes/commerce'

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

function installEmailAuthDbStub() {
  const prevEnv = {
    MONGODB_URI: process.env.MONGODB_URI,
    CUSTOMER_SESSION_SECRET: process.env.CUSTOMER_SESSION_SECRET,
    PHONE_HMAC_SECRET: process.env.PHONE_HMAC_SECRET,
    EMAIL_HMAC_SECRET: process.env.EMAIL_HMAC_SECRET,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
    RESEND_MONTHLY_EMAIL_CAP: process.env.RESEND_MONTHLY_EMAIL_CAP,
    MSG91_AUTH_KEY: process.env.MSG91_AUTH_KEY,
    MSG91_TEMPLATE_ID: process.env.MSG91_TEMPLATE_ID,
    MSG91_SENDER_ID: process.env.MSG91_SENDER_ID,
  }

  process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/email_auth_stub'
  process.env.CUSTOMER_SESSION_SECRET = 'email_test_customer_session_secret_32!'
  process.env.PHONE_HMAC_SECRET = 'email_test_phone_hmac_secret_32_bytes!'
  process.env.EMAIL_HMAC_SECRET = 'email_test_independent_hmac_secret_32!'
  process.env.RESEND_API_KEY = 're_test_secret_api_key_do_not_log'
  process.env.RESEND_FROM_EMAIL = 'Bloom Blossom <no-reply@bloomblossom.in>'
  process.env.RESEND_MONTHLY_EMAIL_CAP = '2800'
  process.env.MSG91_AUTH_KEY = 'msg91_test_email_suite'
  process.env.MSG91_TEMPLATE_ID = 'tmpl_email_suite'
  process.env.MSG91_SENDER_ID = 'BLMBLS'

  const emailChallenges = new Map<string, AnyRecord>()
  const phoneChallenges = new Map<string, AnyRecord>()
  const users = new Map<string, AnyRecord>()
  const quotas = new Map<string, AnyRecord>()
  const rateLimits = new Map<string, { key: string; count: number; expiresAt: Date }>()
  const revokedTokens = new Set<string>()
  const revokedSubjects = new Map<string, { subject: string; revokedBefore: Date; deleted: boolean }>()
  const auditLogs: AnyRecord[] = []

  const origReadyDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState')
  Object.defineProperty(mongoose.connection, 'readyState', {
    get: () => 1,
    configurable: true,
  })
  const origConnect = mongoose.connect
  const origStartSession = mongoose.startSession
  const g = globalThis as unknown as {
    _mongoose?: { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null }
  }
  const prevGlobalMongoose = g._mongoose
  g._mongoose = { conn: mongoose, promise: Promise.resolve(mongoose) }
  ;(mongoose as unknown as { connect: () => Promise<typeof mongoose> }).connect = async () => mongoose
  ;(mongoose as unknown as { startSession: () => Promise<unknown> }).startSession = async () => ({
    withTransaction: async (fn: () => Promise<void>) => {
      await fn()
    },
    endSession: async () => undefined,
  })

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
    ;(m as unknown as { createIndexes: () => Promise<void> }).createIndexes = async () => undefined
    ;(m as unknown as { countDocuments: () => Promise<number> }).countDocuments = async () => 0
    ;(m as unknown as { aggregate: () => Promise<unknown[]> }).aggregate = async () => []
    savedIndexStubs.push(() => {
      if (origIndexes) col.indexes = origIndexes
      ;(m as unknown as { createIndexes: typeof origCreate }).createIndexes = origCreate
      ;(m as unknown as { countDocuments: typeof origCount }).countDocuments = origCount
      ;(m as unknown as { aggregate: typeof origAgg }).aggregate = origAgg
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

  const origEmailChal = {
    findOne: EmailOtpChallengeModel.findOne,
    updateOne: EmailOtpChallengeModel.updateOne,
    findOneAndUpdate: EmailOtpChallengeModel.findOneAndUpdate,
  }
  ;(EmailOtpChallengeModel as unknown as AnyRecord).findOne = (filter: AnyRecord) => {
    for (const c of emailChallenges.values()) {
      if (matchesDocFilter(c, filter)) return wrapQuery({ ...c })
    }
    return wrapQuery(null)
  }
  ;(EmailOtpChallengeModel as unknown as AnyRecord).updateOne = async (
    filter: AnyRecord,
    update: { $set?: AnyRecord },
  ) => {
    const c = emailChallenges.get(String(filter.challengeKey || ''))
    if (!c || !matchesDocFilter(c, filter)) return { matchedCount: 0, modifiedCount: 0 }
    if (update.$set) Object.assign(c, update.$set)
    return { matchedCount: 1, modifiedCount: 1 }
  }
  ;(EmailOtpChallengeModel as unknown as AnyRecord).findOneAndUpdate = (
    filter: AnyRecord,
    update: { $set?: AnyRecord; $unset?: AnyRecord; $inc?: AnyRecord },
    options?: { upsert?: boolean; returnDocument?: string },
  ) => {
    const key = String(filter.challengeKey || '')
    let c = emailChallenges.get(key)
    if (!c && options?.upsert) {
      c = { challengeKey: key, attempts: 0 }
      emailChallenges.set(key, c)
    }
    if (!c || !matchesDocFilter(c, filter)) return wrapQuery(null)
    const before = { ...c }
    if (update.$inc) {
      for (const [k, v] of Object.entries(update.$inc)) {
        c[k] = Number(c[k] ?? 0) + Number(v)
      }
    }
    if (update.$set) Object.assign(c, update.$set)
    if (update.$unset) {
      for (const k of Object.keys(update.$unset)) delete c[k]
    }
    return wrapQuery(options?.returnDocument === 'before' ? before : { ...c })
  }

  const origPhoneChal = {
    findOne: OtpChallengeModel.findOne,
    updateOne: OtpChallengeModel.updateOne,
    findOneAndUpdate: OtpChallengeModel.findOneAndUpdate,
  }
  ;(OtpChallengeModel as unknown as AnyRecord).findOne = (filter: AnyRecord) => {
    for (const c of phoneChallenges.values()) {
      if (matchesDocFilter(c, filter)) return wrapQuery({ ...c })
    }
    return wrapQuery(null)
  }
  ;(OtpChallengeModel as unknown as AnyRecord).updateOne = async (
    filter: AnyRecord,
    update: { $set?: AnyRecord },
  ) => {
    const c = phoneChallenges.get(String(filter.phoneHash || ''))
    if (!c || !matchesDocFilter(c, filter)) return { matchedCount: 0, modifiedCount: 0 }
    if (update.$set) Object.assign(c, update.$set)
    return { matchedCount: 1, modifiedCount: 1 }
  }
  ;(OtpChallengeModel as unknown as AnyRecord).findOneAndUpdate = (
    filter: AnyRecord,
    update: { $set?: AnyRecord; $unset?: AnyRecord; $inc?: AnyRecord },
    options?: { upsert?: boolean; returnDocument?: string },
  ) => {
    const key = String(filter.phoneHash || '')
    let c = phoneChallenges.get(key)
    if (!c && options?.upsert) {
      c = { phoneHash: key, attempts: 0 }
      phoneChallenges.set(key, c)
    }
    if (!c || !matchesDocFilter(c, filter)) return wrapQuery(null)
    const before = { ...c }
    if (update.$inc) {
      for (const [k, v] of Object.entries(update.$inc)) {
        c[k] = Number(c[k] ?? 0) + Number(v)
      }
    }
    if (update.$set) Object.assign(c, update.$set)
    if (update.$unset) {
      for (const k of Object.keys(update.$unset)) delete c[k]
    }
    return wrapQuery(options?.returnDocument === 'before' ? before : { ...c })
  }

  const origQuota = {
    findOneAndUpdate: SmsMonthlyQuotaModel.findOneAndUpdate,
    updateOne: SmsMonthlyQuotaModel.updateOne,
  }
  ;(SmsMonthlyQuotaModel as unknown as AnyRecord).findOneAndUpdate = (
    filter: { monthKey: string },
    update: { $inc?: { count: number }; $set?: AnyRecord; $setOnInsert?: AnyRecord },
    options?: { upsert?: boolean },
  ) => {
    const mk = String(filter.monthKey || '')
    let q = quotas.get(mk)
    if (!q && options?.upsert) {
      q = { monthKey: mk, count: 0, ...(update.$setOnInsert ?? {}) }
      quotas.set(mk, q)
    }
    if (!q || !matchesDocFilter(q, filter as unknown as AnyRecord)) return wrapQuery(null)
    if (update.$inc?.count) q.count = Number(q.count ?? 0) + update.$inc.count
    if (update.$set) Object.assign(q, update.$set)
    return wrapQuery({ ...q })
  }
  ;(SmsMonthlyQuotaModel as unknown as AnyRecord).updateOne = async (
    filter: { monthKey: string },
    update: { $inc?: { count: number } },
  ) => {
    const q = quotas.get(filter.monthKey)
    if (!q || !matchesDocFilter(q, filter as unknown as AnyRecord)) {
      return { matchedCount: 0, modifiedCount: 0 }
    }
    if (update.$inc?.count) q.count = Number(q.count ?? 0) + update.$inc.count
    return { matchedCount: 1, modifiedCount: 1 }
  }

  const origRl = {
    findOne: RateLimitModel.findOne,
    findOneAndUpdate: RateLimitModel.findOneAndUpdate,
    updateOne: RateLimitModel.updateOne,
  }
  ;(RateLimitModel as unknown as AnyRecord).findOne = (filter: { key: string; expiresAt?: { $gt: Date } }) => {
    const entry = rateLimits.get(filter.key)
    if (!entry || entry.expiresAt.getTime() <= Date.now()) return wrapQuery(null)
    return wrapQuery({ ...entry })
  }
  ;(RateLimitModel as unknown as AnyRecord).findOneAndUpdate = (
    filter: { key: string },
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
  ;(RateLimitModel as unknown as AnyRecord).updateOne = async (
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

  const origUser = {
    findOne: UserModel.findOne,
    create: UserModel.create,
    updateOne: UserModel.updateOne,
    findOneAndUpdate: UserModel.findOneAndUpdate,
  }
  ;(UserModel as unknown as AnyRecord).findOne = (filter: AnyRecord) => {
    for (const u of users.values()) {
      if (matchesDocFilter(u, filter)) return wrapQuery({ ...u })
    }
    return wrapQuery(null)
  }
  ;(UserModel as unknown as AnyRecord).create = async (docOrDocs: AnyRecord | AnyRecord[]) => {
    const docs = Array.isArray(docOrDocs) ? docOrDocs : [docOrDocs]
    const created: AnyRecord[] = []
    for (const doc of docs) {
      for (const existing of users.values()) {
        if (doc.phoneKey && existing.phoneKey === doc.phoneKey) {
          const err = new Error('E11000 duplicate phoneKey') as Error & { code?: number }
          err.code = 11000
          throw err
        }
        if (typeof doc.authEmail === 'string' && doc.authEmail && existing.authEmail === doc.authEmail) {
          const err = new Error('E11000 duplicate authEmail') as Error & { code?: number }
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
  ;(UserModel as unknown as AnyRecord).updateOne = async (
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
  ;(UserModel as unknown as AnyRecord).findOneAndUpdate = (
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

  const origAudit = {
    create: AuthAuditLogModel.create,
    countDocuments: AuthAuditLogModel.countDocuments,
  }
  ;(AuthAuditLogModel as unknown as AnyRecord).create = async (doc: AnyRecord) => {
    auditLogs.push({ ...doc, createdAt: new Date() })
    return doc
  }
  ;(AuthAuditLogModel as unknown as AnyRecord).countDocuments = async () => 0

  const origRevTok = {
    exists: RevokedTokenModel.exists,
    updateOne: RevokedTokenModel.updateOne,
  }
  ;(RevokedTokenModel as unknown as AnyRecord).exists = async (filter: { jti: string }) =>
    revokedTokens.has(filter.jti) ? { _id: filter.jti } : null
  ;(RevokedTokenModel as unknown as AnyRecord).updateOne = async (filter: { jti: string }) => {
    revokedTokens.add(filter.jti)
    return { matchedCount: 1, modifiedCount: 1 }
  }

  const origRevSubj = {
    findOne: RevokedSubjectModel.findOne,
    updateOne: RevokedSubjectModel.updateOne,
  }
  ;(RevokedSubjectModel as unknown as AnyRecord).findOne = (filter: { subject: string }) =>
    wrapQuery(revokedSubjects.get(filter.subject) ?? null)
  ;(RevokedSubjectModel as unknown as AnyRecord).updateOne = async (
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
  ;(CartModel as unknown as AnyRecord).findOne = () => wrapQuery(null)
  ;(WishlistModel as unknown as AnyRecord).findOne = () => wrapQuery(null)

  return {
    emailChallenges,
    phoneChallenges,
    users,
    quotas,
    auditLogs,
    restore() {
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
      }
      g._mongoose = prevGlobalMongoose
      ;(mongoose as unknown as { connect: typeof origConnect }).connect = origConnect
      ;(mongoose as unknown as { startSession: typeof origStartSession }).startSession = origStartSession
      if (origReadyDesc) {
        Object.defineProperty(mongoose.connection, 'readyState', origReadyDesc)
      }
      for (const fn of savedIndexStubs) fn()
      EmailOtpChallengeModel.findOne = origEmailChal.findOne
      EmailOtpChallengeModel.updateOne = origEmailChal.updateOne
      EmailOtpChallengeModel.findOneAndUpdate = origEmailChal.findOneAndUpdate
      OtpChallengeModel.findOne = origPhoneChal.findOne
      OtpChallengeModel.updateOne = origPhoneChal.updateOne
      OtpChallengeModel.findOneAndUpdate = origPhoneChal.findOneAndUpdate
      SmsMonthlyQuotaModel.findOneAndUpdate = origQuota.findOneAndUpdate
      SmsMonthlyQuotaModel.updateOne = origQuota.updateOne
      RateLimitModel.findOne = origRl.findOne
      RateLimitModel.findOneAndUpdate = origRl.findOneAndUpdate
      RateLimitModel.updateOne = origRl.updateOne
      UserModel.findOne = origUser.findOne
      UserModel.create = origUser.create
      UserModel.updateOne = origUser.updateOne
      UserModel.findOneAndUpdate = origUser.findOneAndUpdate
      AuthAuditLogModel.create = origAudit.create
      AuthAuditLogModel.countDocuments = origAudit.countDocuments
      RevokedTokenModel.exists = origRevTok.exists
      RevokedTokenModel.updateOne = origRevTok.updateOne
      RevokedSubjectModel.findOne = origRevSubj.findOne
      RevokedSubjectModel.updateOne = origRevSubj.updateOne
      CartModel.findOne = origCartFind
      WishlistModel.findOne = origWishlistFind
    },
  }
}

function extractOtpsFromResendBody(rawBody: string): string | null {
  const m = rawBody.match(/\b(\d{6})\b/)
  return m ? m[1] : null
}

function extractCookieValue(setCookieHeader: string | null, name: string): string {
  if (!setCookieHeader) return ''
  const re = new RegExp(`${name}=([^;]+)`)
  const m = setCookieHeader.match(re)
  return m ? decodeURIComponent(m[1]) : ''
}

test('Resend REST client retries 5xx once, never retries 4xx, and sends Bearer token', async () => {
  const prevKey = process.env.RESEND_API_KEY
  process.env.RESEND_API_KEY = 're_test_key_123'
  try {
    let calls = 0
    const res = await sendResendOtpEmail({
      toEmail: 'ananya@example.com',
      otp: '654321',
      purpose: 'signup',
      fetchImpl: (async (_url, init) => {
        calls++
        const auth = new Headers(init?.headers).get('authorization')
        assert.equal(auth, 'Bearer re_test_key_123')
        if (calls === 1) {
          return new Response(JSON.stringify({ message: 'upstream error' }), { status: 502 })
        }
        return new Response(JSON.stringify({ id: 'email_msg_1' }), { status: 200 })
      }) as typeof fetch,
    })
    assert.equal(calls, 2)
    assert.equal(res.id, 'email_msg_1')

    // 403 invalid key must NOT retry
    let forbiddenCalls = 0
    await assert.rejects(
      () =>
        sendResendOtpEmail({
          toEmail: 'ananya@example.com',
          otp: '654321',
          purpose: 'signup',
          fetchImpl: (async () => {
            forbiddenCalls++
            return new Response(JSON.stringify({ message: 'forbidden' }), { status: 403 })
          }) as typeof fetch,
        }),
      (err: Error & { code?: string; status?: number }) =>
        err.code === 'EMAIL_PROVIDER_ERROR' && err.status === 502,
    )
    assert.equal(forbiddenCalls, 1)
  } finally {
    if (prevKey === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = prevKey
  }
})

test('Email+Password signup -> Email OTP verification -> checkout OTP gate -> login -> forgot/reset password & revocation', async () => {
  const stub = installEmailAuthDbStub()
  const prevFetch = globalThis.fetch
  const sentEmails: Array<{ to: string[]; subject: string; otp: string }> = []

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url)
    if (href.includes('api.resend.com/emails')) {
      const parsed = JSON.parse(String(init?.body || '{}')) as {
        to?: string[]
        subject?: string
        text?: string
      }
      const otp = extractOtpsFromResendBody(parsed.text || '') || ''
      sentEmails.push({
        to: parsed.to || [],
        subject: parsed.subject || '',
        otp,
      })
      return new Response(JSON.stringify({ id: `email_${sentEmails.length}` }), { status: 200 })
    }
    if (href.includes('msg91.com')) {
      return new Response(JSON.stringify({ type: 'success', request_id: 'req_m91_email_flow' }), {
        status: 200,
      })
    }
    throw new Error(`Unexpected external fetch: ${href}`)
  }) as typeof fetch

  const baseHeaders = {
    host: 'bloomblossom.in',
    origin: 'https://bloomblossom.in',
    'Content-Type': 'application/json',
  }

  try {
    // 1. Signup requires T&C/Privacy consent
    const noConsentRes = await emailSignupPost(
      new Request('https://bloomblossom.in/api/auth/email/signup', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({
          name: 'Kavya Nair',
          email: 'kavya.nair@example.com',
          password: 'Password123',
          consentAccepted: false,
        }),
      }),
    )
    assert.equal(noConsentRes.status, 400)

    // 2. Valid signup hashes password, stores ONLY challenge metadata + otpHash (never plaintext OTP/password), sends Resend email
    const signupRes = await emailSignupPost(
      new Request('https://bloomblossom.in/api/auth/email/signup', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({
          name: 'Kavya Nair',
          email: 'Kavya.Nair@Example.com',
          password: 'Password123',
          consentAccepted: true,
        }),
      }),
    )
    assert.equal(signupRes.status, 200)
    assert.equal(sentEmails.length, 1)
    assert.deepEqual(sentEmails[0].to, ['kavya.nair@example.com'])
    const signupOtp = sentEmails[0].otp
    assert.match(signupOtp, /^\d{6}$/)

    // User does NOT exist yet before verifying email OTP (prevents account squatting)
    assert.equal(stub.users.size, 0)
    const serializedChallenges = JSON.stringify([...stub.emailChallenges.values()])
    assert.equal(serializedChallenges.includes(signupOtp), false)
    assert.equal(serializedChallenges.includes('Password123'), false)

    // 3. Resend enforces 60s server cooldown
    const earlyResend = await emailResendPost(
      new Request('https://bloomblossom.in/api/auth/email/resend', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ email: 'kavya.nair@example.com', purpose: 'signup' }),
      }),
    )
    assert.equal(earlyResend.status, 429)
    assert.equal((await earlyResend.json()).code, 'EMAIL_OTP_COOLDOWN')

    // 4. Wrong OTP increments attempts; concurrent valid OTP claims single-use atomically & creates account
    const badVerify = await emailVerifySignupPost(
      new Request('https://bloomblossom.in/api/auth/email/verify-signup', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ email: 'kavya.nair@example.com', otp: '000000' }),
      }),
    )
    assert.equal(badVerify.status, 401)
    assert.equal((await badVerify.json()).code, 'EMAIL_OTP_INVALID')

    const [v1, v2] = await Promise.all([
      emailVerifySignupPost(
        new Request('https://bloomblossom.in/api/auth/email/verify-signup', {
          method: 'POST',
          headers: baseHeaders,
          body: JSON.stringify({ email: 'kavya.nair@example.com', otp: signupOtp }),
        }),
      ),
      emailVerifySignupPost(
        new Request('https://bloomblossom.in/api/auth/email/verify-signup', {
          method: 'POST',
          headers: baseHeaders,
          body: JSON.stringify({ email: 'kavya.nair@example.com', otp: signupOtp }),
        }),
      ),
    ])
    const statuses = [v1.status, v2.status].sort()
    assert.deepEqual(statuses, [200, 409])
    const winnerRes = v1.status === 200 ? v1 : v2
    const winnerBody = await winnerRes.json()
    assert.equal(winnerBody.phoneVerified, false)
    assert.equal(winnerBody.user.email, 'kavya.nair@example.com')
    const sessionToken1 = extractCookieValue(winnerRes.headers.get('set-cookie'), CUSTOMER_COOKIE_NAME)
    assert.ok(sessionToken1)

    // 5. Duplicate email signup returns 409 EMAIL_ALREADY_REGISTERED
    const dupRes = await emailSignupPost(
      new Request('https://bloomblossom.in/api/auth/email/signup', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({
          name: 'Duplicate',
          email: 'kavya.nair@example.com',
          password: 'Password999',
          consentAccepted: true,
        }),
      }),
    )
    assert.equal(dupRes.status, 409)
    assert.equal((await dupRes.json()).code, 'EMAIL_ALREADY_REGISTERED')

    // 6. Checkout blocks unverified mobile with 403 PHONE_NOT_VERIFIED
    const chkBeforePhone = await checkoutPost(
      new Request('https://bloomblossom.in/api/checkout', {
        method: 'POST',
        headers: {
          ...baseHeaders,
          cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(sessionToken1)}`,
        },
        body: '{}',
      }),
    )
    assert.equal(chkBeforePhone.status, 403)
    assert.equal((await chkBeforePhone.json()).code, 'PHONE_NOT_VERIFIED')

    // 7. One-time mobile OTP verification attaches +919870007777 to same UID while preserving authEmail & password
    const smsSend = await otpSendPost(
      new Request('https://bloomblossom.in/api/auth/otp/send', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ phone: '9870007777', consentAccepted: true }),
      }),
    )
    assert.equal(smsSend.status, 200)

    const smsVerify = await otpVerifyPost(
      new Request('https://bloomblossom.in/api/auth/otp/verify', {
        method: 'POST',
        headers: {
          ...baseHeaders,
          cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(sessionToken1)}`,
        },
        body: JSON.stringify({ phone: '9870007777', otp: '123456' }),
      }),
    )
    assert.equal(smsVerify.status, 200)
    const smsVerifyBody = await smsVerify.json()
    assert.equal(smsVerifyBody.user.uid, winnerBody.user.uid)
    assert.equal(smsVerifyBody.user.phone, '+919870007777')
    assert.equal(smsVerifyBody.phoneVerified, true)

    // 8. Future Email+Password login requires no OTP AND remembers phoneVerified=true!
    const badLogin = await emailLoginPost(
      new Request('https://bloomblossom.in/api/auth/email/login', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ email: 'kavya.nair@example.com', password: 'WrongPassword1' }),
      }),
    )
    assert.equal(badLogin.status, 401)

    const goodLogin = await emailLoginPost(
      new Request('https://bloomblossom.in/api/auth/email/login', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ email: 'kavya.nair@example.com', password: 'Password123' }),
      }),
    )
    assert.equal(goodLogin.status, 200)
    const goodLoginBody = await goodLogin.json()
    assert.equal(goodLoginBody.user.uid, winnerBody.user.uid)
    assert.equal(goodLoginBody.phoneVerified, true)
    assert.equal(goodLoginBody.user.phone, '+919870007777')
    const oldSessionCookie = extractCookieValue(goodLogin.headers.get('set-cookie'), CUSTOMER_COOKIE_NAME)

    // 9. Forgot password returns generic 200 without sending email for unknown address (no enumeration)
    const emailsBeforeUnknownForgot = sentEmails.length
    const unknownForgot = await emailForgotPost(
      new Request('https://bloomblossom.in/api/auth/email/forgot-password', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ email: 'unknown.buyer@example.com' }),
      }),
    )
    assert.equal(unknownForgot.status, 200)
    assert.equal(sentEmails.length, emailsBeforeUnknownForgot)

    // Known email receives password reset OTP
    const knownForgot = await emailForgotPost(
      new Request('https://bloomblossom.in/api/auth/email/forgot-password', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ email: 'kavya.nair@example.com' }),
      }),
    )
    assert.equal(knownForgot.status, 200)
    assert.equal(sentEmails.length, emailsBeforeUnknownForgot + 1)
    const resetOtp = sentEmails[sentEmails.length - 1].otp

    // Completing reset sets new password, bumps sessionVersion, invalidates old session immediately
    const resetRes = await emailResetPost(
      new Request('https://bloomblossom.in/api/auth/email/reset-password', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({
          email: 'kavya.nair@example.com',
          otp: resetOtp,
          newPassword: 'NewStrongPassword9',
        }),
      }),
    )
    assert.equal(resetRes.status, 200)
    assert.equal(
      await getCustomerSession(
        new Request('https://bloomblossom.in/api/account/overview', {
          headers: { cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(oldSessionCookie)}` },
        }),
      ),
      null,
    )

    // Old password rejected, new password succeeds
    const oldPwRes = await emailLoginPost(
      new Request('https://bloomblossom.in/api/auth/email/login', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ email: 'kavya.nair@example.com', password: 'Password123' }),
      }),
    )
    assert.equal(oldPwRes.status, 401)
    const newPwRes = await emailLoginPost(
      new Request('https://bloomblossom.in/api/auth/email/login', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ email: 'kavya.nair@example.com', password: 'NewStrongPassword9' }),
      }),
    )
    assert.equal(newPwRes.status, 200)

    // 10. Never log OTP, Resend API key, or plaintext passwords
    const serializedAudit = JSON.stringify(stub.auditLogs)
    assert.equal(serializedAudit.includes(signupOtp), false)
    assert.equal(serializedAudit.includes(resetOtp), false)
    assert.equal(serializedAudit.includes('re_test_secret_api_key_do_not_log'), false)
    assert.equal(serializedAudit.includes('Password123'), false)
    assert.equal(serializedAudit.includes('NewStrongPassword9'), false)
  } finally {
    globalThis.fetch = prevFetch
    stub.restore()
  }
})

test('Email auth enforces 4-attempt lockout, monthly cap concurrency, phone-account merge, and CSRF origin checks', async () => {
  const stub = installEmailAuthDbStub()
  const prevFetch = globalThis.fetch

  globalThis.fetch = (async (url: string | URL | Request) => {
    const href = String(url)
    if (href.includes('api.resend.com/emails')) {
      return new Response(JSON.stringify({ id: 'email_quota_test' }), { status: 200 })
    }
    if (href.includes('msg91.com')) {
      return new Response(JSON.stringify({ type: 'success', request_id: 'req_merge_1' }), { status: 200 })
    }
    return new Response('{}', { status: 200 })
  }) as typeof fetch

  const baseHeaders = {
    host: 'bloomblossom.in',
    origin: 'https://bloomblossom.in',
    'Content-Type': 'application/json',
  }

  try {
    // 1. Origin / CSRF rejection across all email endpoints
    for (const handler of [
      emailSignupPost,
      emailVerifySignupPost,
      emailResendPost,
      emailLoginPost,
      emailForgotPost,
      emailResetPost,
    ]) {
      const badOrigin = await handler(
        new Request('https://bloomblossom.in/api/auth/email/login', {
          method: 'POST',
          headers: {
            host: 'bloomblossom.in',
            origin: 'https://evil.example',
            'Content-Type': 'application/json',
          },
          body: '{}',
        }),
      )
      assert.equal(badOrigin.status, 403)
    }

    // 2. 4 failed verify attempts lock the email challenge for 15 minutes
    const s = await emailSignupPost(
      new Request('https://bloomblossom.in/api/auth/email/signup', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({
          name: 'Lock Test',
          email: 'lockme@example.com',
          password: 'Password123',
          consentAccepted: true,
        }),
      }),
    )
    assert.equal(s.status, 200)
    for (let i = 0; i < 3; i++) {
      const r = await emailVerifySignupPost(
        new Request('https://bloomblossom.in/api/auth/email/verify-signup', {
          method: 'POST',
          headers: baseHeaders,
          body: JSON.stringify({ email: 'lockme@example.com', otp: '111111' }),
        }),
      )
      assert.equal(r.status, 401)
    }
    const lockRes = await emailVerifySignupPost(
      new Request('https://bloomblossom.in/api/auth/email/verify-signup', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ email: 'lockme@example.com', otp: '111111' }),
      }),
    )
    assert.equal(lockRes.status, 429)
    assert.equal((await lockRes.json()).code, 'EMAIL_OTP_LOCKED')

    // 3. Monthly email cap enforces atomic limit concurrently
    stub.quotas.clear()
    process.env.RESEND_MONTHLY_EMAIL_CAP = '2'
    const capResults = await Promise.all(
      [1, 2, 3, 4].map((n) =>
        emailSignupPost(
          new Request('https://bloomblossom.in/api/auth/email/signup', {
            method: 'POST',
            headers: {
              ...baseHeaders,
              'x-real-ip': `203.0.113.${80 + n}`,
            },
            body: JSON.stringify({
              name: `Cap User ${n}`,
              email: `cap${n}@example.com`,
              password: 'Password123',
              consentAccepted: true,
            }),
          }),
        ),
      ),
    )
    assert.equal(capResults.filter((r) => r.status === 200).length, 2)
    assert.equal(capResults.filter((r) => r.status === 503).length, 2)

    // 4. Unverified Email+Password account merges cleanly onto canonical phone-only account upon OTP verification
    await UserModel.create({
      uid: 'usr_phone_canonical_99',
      phone: '+919870008888',
      phoneKey: hashIndianPhone('+919870008888'),
      phoneVerified: true,
      name: 'Rohan Desai',
      firstName: 'Rohan',
      isProfileComplete: true,
      status: 'active',
      sessionVersion: 1,
      tokenVersion: 1,
    })
    await UserModel.create({
      uid: 'usr_email_shell_99',
      authEmail: 'rohan.merge@example.com',
      email: 'rohan.merge@example.com',
      emailVerified: true,
      passwordHash: '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
      phoneVerified: false,
      name: 'Rohan',
      firstName: 'Rohan',
      isProfileComplete: true,
      status: 'active',
      sessionVersion: 1,
      tokenVersion: 1,
    })
    const { createCustomerSession } = await import('../src/backend/auth/customer-auth')
    const shellCookie = await createCustomerSession({
      uid: 'usr_email_shell_99',
      phone: null,
      email: 'rohan.merge@example.com',
      phoneVerified: false,
      isProfileComplete: true,
      sessionVersion: 1,
      tokenVersion: 1,
    })
    await otpSendPost(
      new Request('https://bloomblossom.in/api/auth/otp/send', {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ phone: '9870008888', consentAccepted: true }),
      }),
    )
    const mergeVerify = await otpVerifyPost(
      new Request('https://bloomblossom.in/api/auth/otp/verify', {
        method: 'POST',
        headers: {
          ...baseHeaders,
          cookie: `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(shellCookie)}`,
        },
        body: JSON.stringify({ phone: '9870008888', otp: '123456' }),
      }),
    )
    assert.equal(mergeVerify.status, 200)
    const mergeBody = await mergeVerify.json()
    assert.equal(mergeBody.user.uid, 'usr_phone_canonical_99')
    assert.equal(stub.users.get('usr_phone_canonical_99')?.authEmail, 'rohan.merge@example.com')
    assert.equal(stub.users.get('usr_email_shell_99')?.status, 'deleted')
    assert.equal(stub.users.get('usr_email_shell_99')?.authEmail, undefined)

    // 5. Email login only counts failures toward 429 lockout; Turnstile gates signup before email lookup
    process.env.TURNSTILE_SECRET_KEY = 'turnstile-secret-test'
    const badTurnstileFetch: typeof fetch = async (input) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (u.includes('turnstile')) {
        return new Response(JSON.stringify({ success: false }), { status: 200 })
      }
      return new Response(JSON.stringify({ id: 'ok' }), { status: 200 })
    }
    globalThis.fetch = badTurnstileFetch
    const blockedSignup = await emailSignupPost(
      new Request('https://bloomblossom.in/api/auth/email/signup', {
        method: 'POST',
        headers: { ...baseHeaders, 'x-forwarded-for': '203.0.113.199' },
        body: JSON.stringify({
          name: 'Existing Probe',
          email: 'rohan.merge@example.com',
          password: 'Password123',
          consentAccepted: true,
        }),
      }),
    )
    assert.equal(blockedSignup.status, 403)
    const blockedBody = await blockedSignup.json()
    assert.equal(blockedBody.code, 'BOT_VERIFICATION_REQUIRED')
    delete process.env.TURNSTILE_SECRET_KEY

    // Create verified email login user and verify 6 successful logins succeed, while 6 wrong logins lock out
    await UserModel.create({
      uid: 'usr_email_login_ok_1',
      authEmail: 'locktest@example.com',
      email: 'locktest@example.com',
      emailVerified: true,
      passwordHash: await (await import('bcryptjs')).default.hash('CorrectPass123!', 10),
      phoneVerified: false,
      name: 'Lock Test',
      firstName: 'Lock',
      isProfileComplete: true,
      status: 'active',
      sessionVersion: 1,
      tokenVersion: 1,
    })
    for (let i = 0; i < 6; i++) {
      const okLogin = await emailLoginPost(
        new Request('https://bloomblossom.in/api/auth/email/login', {
          method: 'POST',
          headers: { ...baseHeaders, 'x-forwarded-for': `203.0.113.${210 + i}` },
          body: JSON.stringify({ email: 'locktest@example.com', password: 'CorrectPass123!' }),
        }),
      )
      assert.equal(okLogin.status, 200)
    }
    for (let i = 0; i < 6; i++) {
      const badLogin = await emailLoginPost(
        new Request('https://bloomblossom.in/api/auth/email/login', {
          method: 'POST',
          headers: { ...baseHeaders, 'x-forwarded-for': `203.0.113.${220 + i}` },
          body: JSON.stringify({ email: 'locktest@example.com', password: 'WrongPass999!' }),
        }),
      )
      assert.equal(badLogin.status, 401)
    }
    const lockedLogin = await emailLoginPost(
      new Request('https://bloomblossom.in/api/auth/email/login', {
        method: 'POST',
        headers: { ...baseHeaders, 'x-forwarded-for': '203.0.113.230' },
        body: JSON.stringify({ email: 'locktest@example.com', password: 'CorrectPass123!' }),
      }),
    )
    assert.equal(lockedLogin.status, 429)
  } finally {
    globalThis.fetch = prevFetch
    stub.restore()
  }
})
