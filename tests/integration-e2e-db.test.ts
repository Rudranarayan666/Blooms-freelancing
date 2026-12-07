import test from 'node:test'
import assert from 'node:assert/strict'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectToDatabase } from '../src/backend/database/mongodb'
import {
  CouponModel,
  OrderModel,
  ProductModel,
  UserModel,
} from '../src/backend/database/models'
import { createPrepaidOrderAndMaybeRazorpay } from '../src/backend/payment/payment-service'
import { updateOrderStatusChecked } from '../src/backend/orders/order-service'

dotenv.config({ path: '.env.local' })

const hasDb = Boolean(process.env.MONGODB_URI)

test(
  'E2E checkout enforces live DB prices, coupons, fresh-flower zone checks, idempotency, and cancellation stock release',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now()
    const uid = `uid_e2e_${suffix}`
    const phone = `+9199${String(suffix).slice(-8)}`
    const hamperSlug = `__e2e-hamper-${suffix}`
    const freshSlug = `__e2e-fresh-${suffix}`
    const couponCode = `E2E${String(suffix).slice(-5)}`
    const idempotencyKey = `idem_${suffix}`
    let createdOrderNumber = ''

    await connectToDatabase()
    try {
      await ProductModel.create([
        {
          slug: hamperSlug,
          name: 'E2E Test Hamper',
          price: 1000,
          inStock: true,
          trackInventory: true,
          stockQuantity: 2,
          shippingType: 'pan-india',
          active: true,
        },
        {
          slug: freshSlug,
          name: 'E2E Fresh Rose',
          price: 500,
          inStock: true,
          trackInventory: true,
          stockQuantity: 5,
          shippingType: 'local-fresh',
          categories: ['real'],
          active: true,
        },
      ])

      await CouponModel.create({
        code: couponCode,
        description: 'E2E 10% off capped at 150',
        discountType: 'percent',
        discountValue: 10,
        minOrderAmount: 500,
        maxDiscountAmount: 150,
        usageLimit: 5,
        perCustomerLimit: 1,
        active: true,
      })

      // 1. Fresh flowers must be rejected for non-Mumbai/Thane pincode
      await assert.rejects(
        () =>
          createPrepaidOrderAndMaybeRazorpay({
            uid,
            phone,
            items: [{ slug: freshSlug, qty: 1, itemType: 'standard' }],
            customer: {
              name: 'Delhi Buyer',
              address: 'Connaught Place',
              city: 'New Delhi',
              pincode: '110001',
            },
            requestedPaymentMethod: 'prepaid-whatsapp',
          }),
        /Mumbai & Thane pincodes/,
      )

      // 2. Valid hamper order with coupon & Thane pincode succeeds and reserves stock
      const checkoutRes = await createPrepaidOrderAndMaybeRazorpay({
        uid,
        phone,
        items: [{ slug: hamperSlug, qty: 1, itemType: 'standard' }],
        customer: {
          name: 'Thane Buyer',
          address: 'Halima Apt',
          city: 'Thane',
          pincode: '400612',
        },
        couponCode,
        idempotencyKey,
        personalisation: { giftNote: 'Happy Anniversary', recipientName: 'A', senderName: 'B' },
        substitutionPreference: 'confirm-whatsapp',
        requestedPaymentMethod: 'prepaid-whatsapp',
      })

      createdOrderNumber = checkoutRes.orderNumber
      assert.equal(checkoutRes.order.subtotal, 1000)
      assert.equal(checkoutRes.order.discountAmount, 100)
      // 1000 - 100 = 900 < 999 local free threshold -> 79 shipping
      assert.equal(checkoutRes.order.shippingFee, 79)
      assert.equal(checkoutRes.order.totalAmount, 979)

      const afterBuy = await ProductModel.findOne({ slug: hamperSlug }).lean()
      assert.equal(afterBuy?.stockQuantity, 1)

      // 3. Duplicate idempotencyKey returns identical order without deducting stock again
      const duplicateRes = await createPrepaidOrderAndMaybeRazorpay({
        uid,
        phone,
        items: [{ slug: hamperSlug, qty: 1, itemType: 'standard' }],
        customer: {
          name: 'Thane Buyer',
          address: 'Halima Apt',
          city: 'Thane',
          pincode: '400612',
        },
        couponCode,
        idempotencyKey,
        requestedPaymentMethod: 'prepaid-whatsapp',
      })
      assert.equal(duplicateRes.orderNumber, createdOrderNumber)
      const afterDup = await ProductModel.findOne({ slug: hamperSlug }).lean()
      assert.equal(afterDup?.stockQuantity, 1)

      // 4. Cancelling order restores reserved stock
      await updateOrderStatusChecked(createdOrderNumber, 'cancelled', 'test')
      const afterCancel = await ProductModel.findOne({ slug: hamperSlug }).lean()
      assert.equal(afterCancel?.stockQuantity, 2)
      assert.equal(afterCancel?.inStock, true)
    } finally {
      await Promise.all([
        ProductModel.deleteMany({ slug: { $in: [hamperSlug, freshSlug] } }),
        CouponModel.deleteOne({ code: couponCode }),
        UserModel.deleteOne({ uid }),
        ...(createdOrderNumber ? [OrderModel.deleteOne({ orderNumber: createdOrderNumber })] : []),
      ])
      await mongoose.disconnect()
    }
  },
)
