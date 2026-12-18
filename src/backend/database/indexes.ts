import {
  AdminAuditLogModel,
  AdminUserModel,
  AuthAuditLogModel,
  CartModel,
  CategoryModel,
  ContactInquiryModel,
  CouponModel,
  EmailOtpChallengeModel,
  HamperConfigModel,
  NewsletterSubscriberModel,
  OAuthTransactionModel,
  OrderModel,
  OtpChallengeModel,
  PaymentModel,
  PendingGoogleLinkModel,
  ProductModel,
  RateLimitModel,
  ReviewModel,
  RevokedSubjectModel,
  RevokedTokenModel,
  ShipmentModel,
  SiteContentModel,
  SiteSettingsModel,
  SmsMonthlyQuotaModel,
  UserModel,
  WebhookEventModel,
  WishlistModel,
} from '@/backend/database/models'

/**
 * Startup index initialization.
 *
 * Uses `createIndexes()`, never `syncIndexes()`, so existing indexes are never
 * dropped. `createIndexes()` is idempotent: MongoDB skips indexes that already
 * exist with the same spec.
 *
 * Critical unique indexes are verified before the app serves database traffic.
 * If one is missing and cannot be created (for example because duplicate
 * documents exist), initialization fails loudly instead of running unprotected.
 */

type ExistingIndexInfo = {
  name?: string
  unique?: boolean
}

/** Minimal structural type so any Mongoose model can be checked here. */
type IndexableModel = {
  modelName: string
  collection: { indexes: () => Promise<ExistingIndexInfo[]> }
  createIndexes: () => Promise<unknown>
  schema?: { indexes: () => unknown[] }
}

export class IndexInitializationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'IndexInitializationError'
  }
}

const ALL_MODELS: IndexableModel[] = [
  CategoryModel,
  ProductModel,
  HamperConfigModel,
  CouponModel,
  ReviewModel,
  UserModel,
  CartModel,
  WishlistModel,
  NewsletterSubscriberModel,
  ContactInquiryModel,
  OrderModel,
  PaymentModel,
  WebhookEventModel,
  ShipmentModel,
  SiteContentModel,
  SiteSettingsModel,
  AdminUserModel,
  AdminAuditLogModel,
  RateLimitModel,
  RevokedTokenModel,
  RevokedSubjectModel,
  OtpChallengeModel,
  EmailOtpChallengeModel,
  OAuthTransactionModel,
  PendingGoogleLinkModel,
  SmsMonthlyQuotaModel,
  AuthAuditLogModel,
]

type CriticalIndex = {
  model: IndexableModel
  name: string
  label: string
  duplicateGroupCount: () => Promise<number>
  duplicateHint: string
}

async function countDuplicateOrderIdempotencyKeys(): Promise<number> {
  const rows = await OrderModel.aggregate<{ groups: number }>([
    { $match: { idempotencyKey: { $type: 'string' }, 'customer.uid': { $type: 'string' } } },
    {
      $group: {
        _id: { uid: '$customer.uid', key: '$idempotencyKey' },
        count: { $sum: 1 },
      },
    },
    { $match: { count: { $gt: 1 } } },
    { $count: 'groups' },
  ])
  return rows[0]?.groups ?? 0
}

async function countDuplicateWebhookEvents(): Promise<number> {
  const rows = await WebhookEventModel.aggregate<{ groups: number }>([
    {
      $group: {
        _id: { provider: '$provider', eventId: '$eventId' },
        count: { $sum: 1 },
      },
    },
    { $match: { count: { $gt: 1 } } },
    { $count: 'groups' },
  ])
  return rows[0]?.groups ?? 0
}

function countDuplicateField(model: IndexableModel, field: string) {
  return async (): Promise<number> => {
    const rows = await (
      model as unknown as {
        aggregate: <T>(pipeline: unknown[]) => Promise<T[]>
      }
    ).aggregate<{ groups: number }>([
      { $match: { [field]: { $exists: true, $nin: [null, ''] } } },
      { $group: { _id: `$${field}`, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'groups' },
    ])
    return rows[0]?.groups ?? 0
  }
}

const CRITICAL_INDEXES: CriticalIndex[] = [
  {
    model: OrderModel,
    name: 'customer.uid_1_idempotencyKey_1',
    label: 'checkout idempotency',
    duplicateGroupCount: countDuplicateOrderIdempotencyKeys,
    duplicateHint:
      'Remove or merge duplicate orders that share customer.uid and idempotencyKey before deploying.',
  },
  {
    model: WebhookEventModel,
    name: 'provider_1_eventId_1',
    label: 'webhook deduplication',
    duplicateGroupCount: countDuplicateWebhookEvents,
    duplicateHint:
      'Remove duplicate webhook event documents that share provider and eventId before deploying.',
  },
  {
    model: PaymentModel,
    name: 'razorpayOrderId_1',
    label: 'unique Razorpay order id',
    duplicateGroupCount: countDuplicateField(PaymentModel, 'razorpayOrderId'),
    duplicateHint: 'Remove duplicate payment documents that share razorpayOrderId before deploying.',
  },
  {
    model: OrderModel,
    name: 'orderNumber_1',
    label: 'unique order number',
    duplicateGroupCount: countDuplicateField(OrderModel, 'orderNumber'),
    duplicateHint: 'Remove duplicate orders that share orderNumber before deploying.',
  },
  {
    model: UserModel,
    name: 'uid_1',
    label: 'unique customer uid',
    duplicateGroupCount: countDuplicateField(UserModel, 'uid'),
    duplicateHint: 'Remove duplicate user documents that share uid before deploying.',
  },
  {
    model: CouponModel,
    name: 'code_1',
    label: 'unique coupon code',
    duplicateGroupCount: countDuplicateField(CouponModel, 'code'),
    duplicateHint: 'Remove duplicate coupons that share code before deploying.',
  },
  {
    model: ProductModel,
    name: 'slug_1',
    label: 'unique product slug',
    duplicateGroupCount: countDuplicateField(ProductModel, 'slug'),
    duplicateHint: 'Remove duplicate products that share slug before deploying.',
  },
  {
    model: RateLimitModel,
    name: 'key_1',
    label: 'unique rate-limit key',
    duplicateGroupCount: countDuplicateField(RateLimitModel, 'key'),
    duplicateHint: 'Remove duplicate rate-limit documents that share key before deploying.',
  },
  {
    model: RevokedTokenModel,
    name: 'jti_1',
    label: 'unique revoked token id',
    duplicateGroupCount: countDuplicateField(RevokedTokenModel, 'jti'),
    duplicateHint: 'Remove duplicate revoked-token documents that share jti before deploying.',
  },
  {
    model: OtpChallengeModel,
    name: 'phoneHash_1',
    label: 'unique OTP challenge phone hash',
    duplicateGroupCount: countDuplicateField(OtpChallengeModel, 'phoneHash'),
    duplicateHint: 'Remove duplicate OTP challenge documents that share phoneHash before deploying.',
  },
  {
    model: UserModel,
    name: 'phoneKey_1',
    label: 'unique customer phoneKey',
    duplicateGroupCount: countDuplicateField(UserModel, 'phoneKey'),
    duplicateHint: 'Merge or normalize duplicate user phoneKey values before deploying.',
  },
  {
    model: UserModel,
    name: 'googleSub_1',
    label: 'unique customer googleSub',
    duplicateGroupCount: countDuplicateField(UserModel, 'googleSub'),
    duplicateHint: 'Resolve duplicate user googleSub values before deploying.',
  },
  {
    model: UserModel,
    name: 'authEmail_1',
    label: 'unique customer authEmail',
    duplicateGroupCount: countDuplicateField(UserModel, 'authEmail'),
    duplicateHint: 'Resolve duplicate user authEmail values before deploying.',
  },
  {
    model: EmailOtpChallengeModel,
    name: 'challengeKey_1',
    label: 'unique email OTP challenge key',
    duplicateGroupCount: countDuplicateField(EmailOtpChallengeModel, 'challengeKey'),
    duplicateHint: 'Clean duplicate email OTP challenge documents.',
  },
  {
    model: OAuthTransactionModel,
    name: 'txId_1',
    label: 'unique OAuth transaction id',
    duplicateGroupCount: countDuplicateField(OAuthTransactionModel, 'txId'),
    duplicateHint: 'Clean duplicate OAuth transaction records.',
  },
  {
    model: PendingGoogleLinkModel,
    name: 'pendingId_1',
    label: 'unique pending Google link id',
    duplicateGroupCount: countDuplicateField(PendingGoogleLinkModel, 'pendingId'),
    duplicateHint: 'Clean duplicate pending Google link records.',
  },
  {
    model: SmsMonthlyQuotaModel,
    name: 'monthKey_1',
    label: 'unique SMS monthly quota key',
    duplicateGroupCount: countDuplicateField(SmsMonthlyQuotaModel, 'monthKey'),
    duplicateHint: 'Clean duplicate monthly SMS quota keys.',
  },
]

const NAMESPACE_NOT_FOUND = 26
const INDEX_OPTIONS_CONFLICT = 85
const INDEX_KEY_SPECS_CONFLICT = 86

function isIndexConflictError(error: unknown): boolean {
  const code = (error as { code?: number } | null)?.code
  const codeName = (error as { codeName?: string } | null)?.codeName
  return (
    code === INDEX_OPTIONS_CONFLICT ||
    code === INDEX_KEY_SPECS_CONFLICT ||
    codeName === 'IndexOptionsConflict' ||
    codeName === 'IndexKeySpecsConflict'
  )
}

async function currentIndexMap(model: IndexableModel): Promise<Map<string, ExistingIndexInfo>> {
  try {
    const indexes = await model.collection.indexes()
    const map = new Map<string, ExistingIndexInfo>()
    for (const index of indexes) {
      if (index.name) map.set(index.name, index)
    }
    return map
  } catch (error) {
    // A collection that has never been written to does not exist yet, so it has
    // no indexes. MongoDB reports this as NamespaceNotFound (code 26).
    if ((error as { code?: number } | null)?.code === NAMESPACE_NOT_FOUND) {
      return new Map()
    }
    throw error
  }
}

async function createRemainingIndexesSafely(
  model: IndexableModel,
  criticalIndexNames: Set<string>,
): Promise<string[]> {
  const warnings: string[] = []
  const declared = (model.schema?.indexes() ?? []) as Array<
    [Record<string, 1 | -1 | string>, Record<string, unknown> | undefined]
  >
  const createIndexFn = (
    model.collection as {
      createIndex?: (
        spec: Record<string, 1 | -1 | string>,
        options?: Record<string, unknown>,
      ) => Promise<string>
    }
  ).createIndex
  if (typeof createIndexFn !== 'function' || declared.length === 0) {
    throw new Error('Cannot recover from index options conflict without collection.createIndex')
  }
  for (const [spec, options] of declared) {
    try {
      await createIndexFn.call(model.collection, spec, options)
    } catch (err) {
      const idxName = typeof options?.name === 'string' ? options.name : Object.keys(spec).join('_')
      if (isIndexConflictError(err) && !options?.unique && !criticalIndexNames.has(idxName)) {
        const msg = err instanceof Error ? err.message : String(err)
        warnings.push(`${model.modelName}.${idxName}: ${msg}`)
        continue
      }
      throw err
    }
  }
  return warnings
}

/**
 * Creates every schema index and verifies the critical unique ones.
 * Safe to call more than once; MongoDB does not rebuild identical indexes.
 */
export async function initializeDatabaseIndexes(): Promise<{ ensured: string[] }> {
  const criticalModels = new Set(CRITICAL_INDEXES.map((spec) => spec.model.modelName))
  const criticalNamesByModel = new Map<string, Set<string>>()
  for (const spec of CRITICAL_INDEXES) {
    const set = criticalNamesByModel.get(spec.model.modelName) ?? new Set<string>()
    set.add(spec.name)
    criticalNamesByModel.set(spec.model.modelName, set)
  }

  // 1. Detect duplicate documents before asking MongoDB to build a unique index.
  const existingByModel = new Map<string, Map<string, ExistingIndexInfo>>()
  for (const model of ALL_MODELS) {
    existingByModel.set(model.modelName, await currentIndexMap(model))
  }

  for (const spec of CRITICAL_INDEXES) {
    const existing = existingByModel.get(spec.model.modelName)
    if (existing?.has(spec.name)) continue

    const duplicateGroups = await spec.duplicateGroupCount()
    if (duplicateGroups > 0) {
      throw new IndexInitializationError(
        `Cannot create the ${spec.label} index "${spec.name}" on ${spec.model.modelName}: ` +
          `${duplicateGroups} duplicate group(s) found. ${spec.duplicateHint}`,
      )
    }
  }

  // Models that are missing a critical index must always run createIndexes,
  // even when the raw index count happens to match (for example after a manual
  // index was dropped and an unrelated one was added).
  const modelsMissingCritical = new Set<string>()
  for (const spec of CRITICAL_INDEXES) {
    if (!existingByModel.get(spec.model.modelName)?.has(spec.name)) {
      modelsMissingCritical.add(spec.model.modelName)
    }
  }

  // 2. Create indexes. Critical models fail loudly; the rest only log.
  const failures: string[] = []
  for (const model of ALL_MODELS) {
    const existing = existingByModel.get(model.modelName)
    const declaredIndexes = (model.schema?.indexes() ?? []) as Array<
      [Record<string, unknown>, { name?: string } | undefined]
    >
    const allDeclaredPresent =
      declaredIndexes.length > 0 &&
      declaredIndexes.every(([keys, opts]) => {
        const name =
          typeof opts?.name === 'string' && opts.name
            ? opts.name
            : Object.entries(keys)
                .map(([k, v]) => `${k}_${String(v)}`)
                .join('_')
        return Boolean(existing?.has(name))
      })
    // Nothing to do when every declared index is already present. A healthy
    // deployment then needs no index-creation privilege on each boot.
    if (allDeclaredPresent && !modelsMissingCritical.has(model.modelName)) {
      continue
    }

    try {
      await model.createIndexes()
    } catch (error) {
      if (isIndexConflictError(error)) {
        try {
          const warnings = await createRemainingIndexesSafely(
            model,
            criticalNamesByModel.get(model.modelName) ?? new Set(),
          )
          if (warnings.length > 0) {
            console.warn('[indexes] non-critical index option mismatch:', warnings.join(' | '))
          }
          continue
        } catch (recoveryError) {
          const msg = recoveryError instanceof Error ? recoveryError.message : String(recoveryError)
          if (criticalModels.has(model.modelName)) {
            throw new IndexInitializationError(
              `Failed to create indexes on ${model.modelName}: ${msg}`,
            )
          }
          failures.push(`${model.modelName}: ${msg}`)
          console.error(`[indexes] non-critical index creation failed on ${model.modelName}:`, recoveryError)
          continue
        }
      }

      const message = error instanceof Error ? error.message : String(error)
      if (criticalModels.has(model.modelName)) {
        throw new IndexInitializationError(
          `Failed to create indexes on ${model.modelName}: ${message}`,
        )
      }
      failures.push(`${model.modelName}: ${message}`)
      console.error(`[indexes] non-critical index creation failed on ${model.modelName}:`, error)
    }
  }

  // 3. Verify the critical unique indexes really exist now.
  const missing: string[] = []
  const ensured: string[] = []
  const verifiedByModel = new Map<string, Map<string, ExistingIndexInfo>>()
  for (const model of ALL_MODELS) {
    if (!criticalModels.has(model.modelName)) continue
    verifiedByModel.set(model.modelName, await currentIndexMap(model))
  }

  for (const spec of CRITICAL_INDEXES) {
    const info = verifiedByModel.get(spec.model.modelName)?.get(spec.name)
    if (info && info.unique !== false) {
      ensured.push(`${spec.model.modelName}.${spec.name}`)
    } else {
      missing.push(`${spec.model.modelName}.${spec.name}`)
    }
  }

  if (missing.length > 0) {
    throw new IndexInitializationError(
      `Critical unique indexes are missing after creation: ${missing.join(', ')}. ` +
        'Fix duplicate data or permissions before serving traffic.',
    )
  }

  if (failures.length > 0) {
    console.warn('[indexes] some non-critical indexes could not be created:', failures.join(' | '))
  }

  return { ensured }
}

let ensurePromise: Promise<{ ensured: string[] }> | null = null

/**
 * Runs index initialization once per process. A failed run is not cached, so a
 * later connection attempt retries instead of staying unprotected forever.
 */
export async function ensureDatabaseIndexes(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = initializeDatabaseIndexes().catch((error) => {
      ensurePromise = null
      throw error
    })
  }
  await ensurePromise
}
