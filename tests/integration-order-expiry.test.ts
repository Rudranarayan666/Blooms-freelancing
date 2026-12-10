import test from 'node:test'
import assert from 'node:assert/strict'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectToDatabase } from '../src/backend/database/mongodb'
import { CouponModel, OrderModel, ProductModel } from '../src/backend/database/models'
import { reconcileExpiredOrders } from '../src/backend/payment/payment-service'
import { evaluateCouponForCustomer } from '../src/backend/catalog/pricing-service'
import { DEFAULT_SITE_SETTINGS } from '../src/shared/types/commerce'

dotenv.config({ path: '.env.local' })

const hasDb = Boolean(process.env.MONGODB_URI)
const HOUR = 60 * 60 * 1000

test.before(async () => {
  if (!hasDb) return
  await connectToDatabase()
})

test.after(async () => {
  if (!hasDb) return
  await mongoose.disconnect()
})

async function createExpiredPrepaidOrder(params: {
  suffix: string
  productSlug: string
  stockQuantity: number
  expiresAt?: Date | null
  paymentStatus?: 'pending' | 'paid' | 'failed'
  couponCode?: string
}) {
  await ProductModel.create({
    slug: params.productSlug,
    name: 'Expiry Test Rose',
    price: 249,
    inStock: true,
    stockQuantity: params.stockQuantity,
    trackInventory: true,
    images: [],
    categories: [],
    active: true,
  })

  const order = await OrderModel.create({
    orderNumber: `BBEXP${params.suffix}`,
    items: [{ slug: params.productSlug, name: 'Expiry Test Rose', price: 249, quantity: 1 }],
    subtotal: 249,
    totalAmount: 249,
    ...(params.couponCode ? { couponCode: params.couponCode } : {}),
    customer: {
      name: 'Expiry Buyer',
      uid: `uid_exp_${params.suffix}`,
      pincode: '400612',
    },
    paymentMethod: 'prepaid-whatsapp',
    paymentStatus: params.paymentStatus ?? 'pending',
    inventoryReserved: true,
    reservedItems: [{ slug: params.productSlug, quantity: 1 }],
    status: 'pending',
    ...(params.expiresAt === null
      ? {}
      : { expiresAt: params.expiresAt ?? new Date(Date.now() - 60 * 1000) }),
  })

  return order
}

async function cleanupOrder(orderId: unknown, productSlug: string) {
  await Promise.all([
    OrderModel.deleteOne({ _id: orderId }),
    ProductModel.deleteOne({ slug: productSlug }),
  ])
}

test(
  'an expired prepaid order is cancelled and its stock is restored',
  { skip: !hasDb },
  async () => {
    const suffix = `${Date.now()}a`
    const productSlug = `exp-rose-${suffix}`
    const order = await createExpiredPrepaidOrder({ suffix, productSlug, stockQuantity: 3 })
    try {
      const summary = await reconcileExpiredOrders()
      assert.ok(summary.expiredCancelled >= 1)

      const fresh = await OrderModel.findById(order._id).lean()
      assert.equal(fresh?.status, 'cancelled')
      assert.equal(fresh?.paymentStatus, 'failed')
      assert.equal(fresh?.inventoryReserved, false)
      assert.equal(fresh?.expiresAt, undefined)

      const product = await ProductModel.findOne({ slug: productSlug }).lean()
      assert.equal(product?.stockQuantity, 4)
    } finally {
      await cleanupOrder(order._id, productSlug)
    }
  },
)

test(
  'repeated reconciliation cancels once and never restores stock twice',
  { skip: !hasDb },
  async () => {
    const suffix = `${Date.now()}b`
    const productSlug = `exp-rose-${suffix}`
    const order = await createExpiredPrepaidOrder({ suffix, productSlug, stockQuantity: 3 })
    try {
      await reconcileExpiredOrders()
      const second = await reconcileExpiredOrders()
      assert.equal(second.expiredCancelled, 0)

      const product = await ProductModel.findOne({ slug: productSlug }).lean()
      assert.equal(product?.stockQuantity, 4)
    } finally {
      await cleanupOrder(order._id, productSlug)
    }
  },
)

test(
  'concurrent reconciliation releases a reservation exactly once',
  { skip: !hasDb },
  async () => {
    const suffix = `${Date.now()}c`
    const productSlug = `exp-rose-${suffix}`
    const order = await createExpiredPrepaidOrder({ suffix, productSlug, stockQuantity: 3 })
    try {
      await Promise.all([reconcileExpiredOrders(), reconcileExpiredOrders()])

      const product = await ProductModel.findOne({ slug: productSlug }).lean()
      assert.equal(product?.stockQuantity, 4)

      const fresh = await OrderModel.findById(order._id).lean()
      assert.equal(fresh?.status, 'cancelled')
    } finally {
      await cleanupOrder(order._id, productSlug)
    }
  },
)

test(
  'a paid order is never cancelled even when its expiry time has passed',
  { skip: !hasDb },
  async () => {
    const suffix = `${Date.now()}d`
    const productSlug = `exp-rose-${suffix}`
    const order = await createExpiredPrepaidOrder({
      suffix,
      productSlug,
      stockQuantity: 3,
      paymentStatus: 'paid',
    })
    try {
      await reconcileExpiredOrders()

      const fresh = await OrderModel.findById(order._id).lean()
      assert.equal(fresh?.status, 'pending')
      assert.equal(fresh?.paymentStatus, 'paid')

      const product = await ProductModel.findOne({ slug: productSlug }).lean()
      assert.equal(product?.stockQuantity, 3)
    } finally {
      await cleanupOrder(order._id, productSlug)
    }
  },
)

test(
  'unpaid pending orders do not block per-customer coupon eligibility while paid orders do',
  { skip: !hasDb },
  async () => {
    const suffix = `${Date.now()}e`
    const productSlug = `exp-rose-${suffix}`
    const code = `EXP${suffix.slice(-6).toUpperCase()}`
    const settings = { ...DEFAULT_SITE_SETTINGS, couponsEnabled: true }

    await CouponModel.create({
      code,
      discountType: 'percent',
      discountValue: 10,
      active: true,
      perCustomerLimit: 1,
      usedCount: 0,
    })

    const order = await createExpiredPrepaidOrder({
      suffix,
      productSlug,
      stockQuantity: 3,
      couponCode: code,
      paymentStatus: 'pending',
    })

    try {
      const whilePending = await evaluateCouponForCustomer({
        code,
        subtotal: 500,
        uid: `uid_exp_${suffix}`,
        settings,
      })
      assert.equal(whilePending.valid, true)
      assert.equal(whilePending.discountAmount, 50)

      await OrderModel.updateOne({ _id: order._id }, { $set: { paymentStatus: 'paid', status: 'confirmed' } })

      const afterPaid = await evaluateCouponForCustomer({
        code,
        subtotal: 500,
        uid: `uid_exp_${suffix}`,
        settings,
      })
      assert.equal(afterPaid.valid, false)
      assert.match(afterPaid.reason ?? '', /already used/i)
    } finally {
      await Promise.all([
        cleanupOrder(order._id, productSlug),
        CouponModel.deleteOne({ code }),
      ])
    }
  },
)

test(
  'legacy prepaid orders without an expiry date still expire after the policy window',
  { skip: !hasDb },
  async () => {
    const suffix = `${Date.now()}f`
    const productSlug = `exp-rose-${suffix}`
    const order = await createExpiredPrepaidOrder({
      suffix,
      productSlug,
      stockQuantity: 3,
      expiresAt: null,
    })
    try {
      await OrderModel.collection.updateOne(
        { _id: order._id },
        { $set: { createdAt: new Date(Date.now() - 48 * HOUR) } },
      )

      await reconcileExpiredOrders()

      const fresh = await OrderModel.findById(order._id).lean()
      assert.equal(fresh?.status, 'cancelled')

      const product = await ProductModel.findOne({ slug: productSlug }).lean()
      assert.equal(product?.stockQuantity, 4)
    } finally {
      await cleanupOrder(order._id, productSlug)
    }
  },
)

test(
  'a database failure during reconciliation keeps the order unpaid and retryable',
  { skip: !hasDb },
  async () => {
    const suffix = `${Date.now()}g`
    const productSlug = `exp-rose-${suffix}`
    const order = await createExpiredPrepaidOrder({ suffix, productSlug, stockQuantity: 3 })

    const originalUpdateOne = ProductModel.updateOne
    try {
      ;(ProductModel as unknown as { updateOne: unknown }).updateOne = async () => {
        throw new Error('simulated database failure')
      }

      await assert.rejects(() => reconcileExpiredOrders(), /simulated database failure/)

      const fresh = await OrderModel.findById(order._id).lean()
      assert.equal(fresh?.status, 'pending')
      assert.equal(fresh?.inventoryReserved, true)

      const product = await ProductModel.findOne({ slug: productSlug }).lean()
      assert.equal(product?.stockQuantity, 3)
    } finally {
      ;(ProductModel as unknown as { updateOne: unknown }).updateOne = originalUpdateOne
      await cleanupOrder(order._id, productSlug)
    }
  },
)
