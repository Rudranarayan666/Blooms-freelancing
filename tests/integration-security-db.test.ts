import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'crypto'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectToDatabase } from '../src/backend/database/mongodb'
import {
  CouponModel,
  OrderModel,
  ProductModel,
  RevokedSubjectModel,
  ShipmentModel,
  UserModel,
  WebhookEventModel,
} from '../src/backend/database/models'
import {
  deleteCustomerAccountAndData,
  getOrderByNumberForCustomer,
} from '../src/backend/orders/order-service'
import {
  createPrepaidOrderAndMaybeRazorpay,
  issueOrderRefund,
  processRazorpayWebhook,
} from '../src/backend/payment/payment-service'
import {
  approveOrderForDispatch,
  createAndDispatchShiprocketShipment,
  processShiprocketWebhook,
} from '../src/backend/shipping/shipment-service'
import { evaluateCouponForCustomer } from '../src/backend/catalog/pricing-service'
import { DEFAULT_SITE_SETTINGS } from '../src/shared/types/commerce'

dotenv.config({ path: '.env.local' })

const hasDb = Boolean(process.env.MONGODB_URI)

test.before(async () => {
  if (!hasDb) return
  await connectToDatabase()
})

test.after(async () => {
  if (!hasDb) return
  await mongoose.disconnect()
})

test(
  'customer isolation, deleted account tombstone, and PII anonymization hold in DB',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now()
    const uidA = `uid_sec_a_${suffix}`
    const uidB = `uid_sec_b_${suffix}`
    const orderNumber = `BBSECA${suffix}`
    const productSlug = `__sec-rose-${suffix}`

    try {
      await ProductModel.create({
        slug: productSlug,
        name: 'Security Isolation Rose',
        price: 499,
        inStock: true,
        trackInventory: true,
        stockQuantity: 10,
        shippingType: 'pan-india',
        active: true,
      })

      await UserModel.create({
        uid: uidA,
        phone: `+9198${String(suffix).slice(-8)}`,
        name: 'Customer A',
        email: `custA_${suffix}@example.com`,
        addresses: [],
      })

      await OrderModel.create({
        orderNumber,
        items: [{ slug: productSlug, name: 'Security Isolation Rose', price: 499, quantity: 1 }],
        subtotal: 499,
        totalAmount: 499,
        customer: {
          uid: uidA,
          name: 'Customer A',
          phone: `+9198${String(suffix).slice(-8)}`,
          address: 'Private Street 1',
          city: 'Thane',
          pincode: '400612',
        },
        paymentMethod: 'razorpay',
        paymentStatus: 'paid',
        status: 'confirmed',
      })

      // Customer B cannot read Customer A's order
      const crossRead = await getOrderByNumberForCustomer(orderNumber, uidB, `+9197${String(suffix).slice(-8)}`)
      assert.equal(crossRead, null)

      // Deleting Customer A revokes subject sessions across devices and scrubs PII
      const res = await deleteCustomerAccountAndData(uidA, `+9198${String(suffix).slice(-8)}`)
      assert.equal(res.deletedProfile, true)

      const tombstone = await RevokedSubjectModel.findOne({ subject: `customer:${uidA}` }).lean()
      assert.equal(tombstone?.deleted, true)

      const anonymized = await OrderModel.findOne({ orderNumber }).lean()
      assert.equal(anonymized?.customer?.uid, null)
      assert.equal(anonymized?.customer?.phone, 'deleted')
      assert.equal(anonymized?.customer?.pincode, '000000')
    } finally {
      await Promise.all([
        ProductModel.deleteOne({ slug: productSlug }),
        UserModel.deleteOne({ uid: uidA }),
        OrderModel.deleteOne({ orderNumber }),
        RevokedSubjectModel.deleteOne({ subject: `customer:${uidA}` }),
      ])
    }
  },
)

test(
  'prepaid-whatsapp blocked when Razorpay enabled, coupon pending limit enforced, and mismatched payment.authorized never captures',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now() + 5
    const uid = `uid_sec_pay_${suffix}`
    const phone = `+9196${String(suffix).slice(-8)}`
    const slug = `__sec-pay-${suffix}`
    const code = `SEC${String(suffix).slice(-6)}`
    const orderNumber = `BBSECM${suffix}`
    const rzpOrderId = `order_secm_${suffix}`
    const rzpPaymentId = `pay_secm_${suffix}`
    const eventId = `evt_secm_${suffix}`

    const prevKeyId = process.env.RAZORPAY_KEY_ID
    const prevKeySec = process.env.RAZORPAY_KEY_SECRET
    const prevWhSec = process.env.RAZORPAY_WEBHOOK_SECRET
    const prevAllowWa = process.env.ALLOW_WHATSAPP_PREPAID
    delete process.env.ALLOW_WHATSAPP_PREPAID

    const origFetch = globalThis.fetch
    let captureCalled = false
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/capture')) {
        captureCalled = true
      }
      if (init?.method === 'GET' && url.endsWith(`/payments/${rzpPaymentId}`)) {
        return new Response(
          JSON.stringify({
            id: rzpPaymentId,
            entity: 'payment',
            amount: 100, // Mismatched ₹1 vs ₹499 expected
            currency: 'INR',
            status: 'authorized',
            order_id: rzpOrderId,
            method: 'upi',
            captured: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    try {
      await ProductModel.create({
        slug,
        name: 'Sec Payment Rose',
        price: 499,
        inStock: true,
        trackInventory: true,
        stockQuantity: 10,
        shippingType: 'pan-india',
        active: true,
      })
      await CouponModel.create({
        code,
        discountType: 'flat',
        discountValue: 50,
        perCustomerLimit: 1,
        usageLimit: 5,
        usedCount: 0,
        active: true,
      })

      process.env.RAZORPAY_KEY_ID = 'rzp_test_sec'
      process.env.RAZORPAY_KEY_SECRET = 'rzp_test_sec_secret'
      process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_test_sec'

      await assert.rejects(
        () =>
          createPrepaidOrderAndMaybeRazorpay({
            uid,
            phone,
            items: [{ slug, qty: 1, itemType: 'standard' }],
            customer: { name: 'Buyer', address: 'Thane Street', city: 'Thane', pincode: '400612' },
            requestedPaymentMethod: 'prepaid-whatsapp',
          }),
        /Online prepaid checkout is required/i,
      )

      // Active unexpired pending order blocks duplicate coupon evaluation
      await OrderModel.create({
        orderNumber,
        items: [{ slug, name: 'Sec Payment Rose', price: 499, quantity: 1 }],
        subtotal: 499,
        totalAmount: 499,
        couponCode: code,
        couponReserved: true,
        customer: { uid, name: 'Buyer', pincode: '400612' },
        paymentMethod: 'razorpay',
        paymentStatus: 'pending',
        razorpayOrderId: rzpOrderId,
        status: 'pending',
        expiresAt: new Date(Date.now() + 25 * 60 * 1000),
      })

      const evalBlocked = await evaluateCouponForCustomer({
        code,
        subtotal: 499,
        uid,
        settings: { ...DEFAULT_SITE_SETTINGS, couponsEnabled: true },
      })
      assert.equal(evalBlocked.valid, false)

      // Mismatched payment.authorized webhook must NEVER trigger /capture
      const hookPayload = JSON.stringify({
        event: 'payment.authorized',
        payload: { payment: { entity: { id: rzpPaymentId, order_id: rzpOrderId, amount: 100, currency: 'INR' } } },
      })
      const sig = createHmac('sha256', 'whsec_test_sec').update(hookPayload).digest('hex')
      await processRazorpayWebhook({ rawBody: hookPayload, signature: sig, eventIdHeader: eventId })
      assert.equal(captureCalled, false)

      // NaN refund amount must fail validation immediately
      await assert.rejects(
        () => issueOrderRefund({ orderNumber, amountInr: Number.NaN }),
        /Invalid input|Invalid refund details/i,
      )
    } finally {
      globalThis.fetch = origFetch
      if (prevKeyId === undefined) delete process.env.RAZORPAY_KEY_ID
      else process.env.RAZORPAY_KEY_ID = prevKeyId
      if (prevKeySec === undefined) delete process.env.RAZORPAY_KEY_SECRET
      else process.env.RAZORPAY_KEY_SECRET = prevKeySec
      if (prevWhSec === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET
      else process.env.RAZORPAY_WEBHOOK_SECRET = prevWhSec
      if (prevAllowWa !== undefined) process.env.ALLOW_WHATSAPP_PREPAID = prevAllowWa

      await Promise.all([
        ProductModel.deleteOne({ slug }),
        CouponModel.deleteOne({ code }),
        OrderModel.deleteOne({ orderNumber }),
        WebhookEventModel.deleteOne({ provider: 'razorpay', eventId }),
      ])
    }
  },
)

test(
  'shiprocket enforces payment before dispatch and prevents delivered order regression',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now() + 9
    const orderNumber = `BBSECSR${suffix}`
    const eventId = `evt_sr_${suffix}`
    const prevSrToken = process.env.SHIPROCKET_WEBHOOK_TOKEN
    process.env.SHIPROCKET_WEBHOOK_TOKEN = 'sr_sec_tok'

    try {
      await OrderModel.create({
        orderNumber,
        items: [{ slug: 'test-rose', name: 'Test Rose', price: 499, quantity: 1 }],
        subtotal: 499,
        totalAmount: 499,
        customer: { uid: `uid_sr_${suffix}`, name: 'Buyer', pincode: '400612' },
        paymentMethod: 'prepaid-whatsapp',
        paymentStatus: 'pending',
        status: 'pending',
      })

      // Unpaid prepaid-whatsapp order cannot be approved/dispatched
      await assert.rejects(() => approveOrderForDispatch(orderNumber), /payment must be captured/i)

      await OrderModel.updateOne(
        { orderNumber },
        { $set: { paymentStatus: 'paid', status: 'delivered', shipmentStatus: 'delivered', dispatchApproved: true } },
      )
      await ShipmentModel.create({
        orderNumber,
        provider: 'shiprocket',
        awbCode: `AWBSEC${suffix}`,
        status: 'delivered',
      })

      // Delayed IN TRANSIT webhook must not regress delivered order or shipment
      const body = JSON.stringify({
        event_id: eventId,
        awb: `AWBSEC${suffix}`,
        order_id: orderNumber,
        current_status: 'IN TRANSIT',
      })
      await processShiprocketWebhook({ rawBody: body, tokenHeader: 'sr_sec_tok' })

      const freshOrder = await OrderModel.findOne({ orderNumber }).lean()
      const freshShip = await ShipmentModel.findOne({ orderNumber }).lean()
      assert.equal(freshOrder?.status, 'delivered')
      assert.equal(freshShip?.status, 'delivered')

      // Re-dispatching delivered/cancelled shipment is blocked
      process.env.SHIPROCKET_EMAIL = 'test@example.com'
      process.env.SHIPROCKET_PASSWORD = 'test'
      await assert.rejects(
        () => createAndDispatchShiprocketShipment({ orderNumber }),
        /already delivered/i,
      )
    } finally {
      delete process.env.SHIPROCKET_EMAIL
      delete process.env.SHIPROCKET_PASSWORD
      if (prevSrToken === undefined) delete process.env.SHIPROCKET_WEBHOOK_TOKEN
      else process.env.SHIPROCKET_WEBHOOK_TOKEN = prevSrToken

      await Promise.all([
        OrderModel.deleteOne({ orderNumber }),
        ShipmentModel.deleteOne({ orderNumber }),
        WebhookEventModel.deleteOne({ provider: 'shiprocket', eventId }),
      ])
    }
  },
)
