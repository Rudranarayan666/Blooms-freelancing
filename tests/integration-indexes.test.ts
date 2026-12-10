import test from 'node:test'
import assert from 'node:assert/strict'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectToDatabase } from '../src/backend/database/mongodb'
import {
  IndexInitializationError,
  initializeDatabaseIndexes,
} from '../src/backend/database/indexes'
import { OrderModel, WebhookEventModel } from '../src/backend/database/models'

dotenv.config({ path: '.env.local' })

// This file drops and rebuilds indexes, so it must never share a database with
// another test file. Node runs test files in parallel processes.
{
  const raw = process.env.MONGODB_URI
  if (raw) {
    const [beforeQuery, query] = raw.split('?')
    const schemeEnd = beforeQuery.indexOf('://') + 3
    const slashIndex = beforeQuery.indexOf('/', schemeEnd)
    const host = slashIndex === -1 ? beforeQuery : beforeQuery.slice(0, slashIndex)
    process.env.MONGODB_URI = `${host}/bloom_audit_index_test${query ? `?${query}` : ''}`
  }
}

const hasDb = Boolean(process.env.MONGODB_URI)
const IDEMPOTENCY_INDEX = 'customer.uid_1_idempotencyKey_1'
const WEBHOOK_INDEX = 'provider_1_eventId_1'

test.before(async () => {
  if (!hasDb) return
  await connectToDatabase()
})

test.after(async () => {
  if (!hasDb) return
  await mongoose.disconnect()
})

async function indexNames(model: { collection: { indexes: () => Promise<Array<{ name?: string }>> } }) {
  const indexes = await model.collection.indexes()
  return indexes.map((index) => index.name ?? '')
}

test(
  'startup creates and verifies the critical unique indexes',
  { skip: !hasDb },
  async () => {
    const summary = await initializeDatabaseIndexes()
    assert.ok(summary.ensured.includes(`Order.${IDEMPOTENCY_INDEX}`))
    assert.ok(summary.ensured.includes(`WebhookEvent.${WEBHOOK_INDEX}`))

    assert.ok((await indexNames(OrderModel)).includes(IDEMPOTENCY_INDEX))
    assert.ok((await indexNames(WebhookEventModel)).includes(WEBHOOK_INDEX))
  },
)

test(
  'index initialization is idempotent and safe to repeat',
  { skip: !hasDb },
  async () => {
    await initializeDatabaseIndexes()
    const again = await initializeDatabaseIndexes()
    assert.ok(again.ensured.length > 0)

    const names = await indexNames(OrderModel)
    assert.equal(
      names.filter((name) => name === IDEMPOTENCY_INDEX).length,
      1,
      'the unique index must not be duplicated',
    )
  },
)

test(
  'duplicate idempotency keys stop startup with a clear message',
  { skip: !hasDb },
  async () => {
    const uid = `dup_uid_${Date.now()}`
    const suffix = Date.now()

    // Simulate an older deployment where the unique index was never built.
    const names = await indexNames(OrderModel)
    if (names.includes(IDEMPOTENCY_INDEX)) {
      await OrderModel.collection.dropIndex(IDEMPOTENCY_INDEX)
    }

    await OrderModel.collection.insertMany([
      {
        orderNumber: `DUP${suffix}1`,
        subtotal: 1,
        totalAmount: 1,
        items: [],
        customer: { uid, name: 'Duplicate' },
        idempotencyKey: 'same-key',
        status: 'pending',
      },
      {
        orderNumber: `DUP${suffix}2`,
        subtotal: 1,
        totalAmount: 1,
        items: [],
        customer: { uid, name: 'Duplicate' },
        idempotencyKey: 'same-key',
        status: 'pending',
      },
    ])

    try {
      await assert.rejects(
        () => initializeDatabaseIndexes(),
        (error: unknown) =>
          error instanceof IndexInitializationError &&
          /duplicate group/i.test(error.message) &&
          /idempotency/i.test(error.message),
      )
    } finally {
      await OrderModel.deleteMany({ 'customer.uid': uid })
    }

    // After the duplicate rows are gone the index is created again.
    const recovered = await initializeDatabaseIndexes()
    assert.ok(recovered.ensured.includes(`Order.${IDEMPOTENCY_INDEX}`))
  },
)
