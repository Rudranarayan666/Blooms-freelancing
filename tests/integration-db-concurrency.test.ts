import test from 'node:test'
import assert from 'node:assert/strict'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { ProductModel } from '../src/backend/database/models'
import { reserveStockBatch, releaseStockBatch } from '../src/backend/catalog/inventory-service'
import { connectToDatabase } from '../src/backend/database/mongodb'

dotenv.config({ path: '.env.local' })

const hasDb = Boolean(process.env.MONGODB_URI)

test(
  'atomic inventory reservation prevents overselling under concurrent requests',
  { skip: !hasDb },
  async () => {
    const testSlug = `__test-concurrency-${Date.now()}`
    await connectToDatabase()

    try {
      await ProductModel.create({
        slug: testSlug,
        name: 'Concurrency Test Rose',
        price: 499,
        inStock: true,
        trackInventory: true,
        stockQuantity: 3,
        active: true,
      })

      const attempts = Array.from({ length: 8 }, () =>
        reserveStockBatch([{ slug: testSlug, quantity: 1 }]),
      )
      const results = await Promise.allSettled(attempts)

      const fulfilled = results.filter((r) => r.status === 'fulfilled')
      const rejected = results.filter((r) => r.status === 'rejected')

      assert.equal(fulfilled.length, 3, 'Exactly 3 concurrent reservations must succeed')
      assert.equal(rejected.length, 5, 'Remaining 5 concurrent requests must fail cleanly')

      const afterReserve = await ProductModel.findOne({ slug: testSlug }).lean()
      assert.equal(afterReserve?.stockQuantity, 0)
      assert.equal(afterReserve?.inStock, false)

      await releaseStockBatch([{ slug: testSlug, quantity: 2 }])
      const afterRelease = await ProductModel.findOne({ slug: testSlug }).lean()
      assert.equal(afterRelease?.stockQuantity, 2)
      assert.equal(afterRelease?.inStock, true)
    } finally {
      await ProductModel.deleteOne({ slug: testSlug })
      await mongoose.disconnect()
    }
  },
)
