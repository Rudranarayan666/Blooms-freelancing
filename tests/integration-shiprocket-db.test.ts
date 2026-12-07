import test from 'node:test'
import assert from 'node:assert/strict'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectToDatabase } from '../src/backend/database/mongodb'
import {
  AdminAuditLogModel,
  OrderModel,
  ShipmentModel,
  WebhookEventModel,
} from '../src/backend/database/models'
import { clearShiprocketTokenCache } from '../src/backend/shipping/shiprocket'
import {
  approveOrderForDispatch,
  createAndDispatchShiprocketShipment,
  processShiprocketWebhook,
} from '../src/backend/shipping/shipment-service'

dotenv.config({ path: '.env.local' })

const hasDb = Boolean(process.env.MONGODB_URI)

test(
  'Shiprocket requires manual dispatch approval, stores AWB, and processes idempotent tracking webhooks',
  { skip: !hasDb },
  async () => {
    const suffix = Date.now()
    const orderNumber = `BBSR${suffix}`
    const awbCode = `AWB${suffix}`
    const prevEmail = process.env.SHIPROCKET_EMAIL
    const prevPass = process.env.SHIPROCKET_PASSWORD
    const prevHook = process.env.SHIPROCKET_WEBHOOK_TOKEN
    const prevFetch = globalThis.fetch

    process.env.SHIPROCKET_EMAIL = 'ops@bloomblossom.in'
    process.env.SHIPROCKET_PASSWORD = 'secret'
    process.env.SHIPROCKET_WEBHOOK_TOKEN = 'sr_hook_live_test'
    clearShiprocketTokenCache()

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/login')) {
        return new Response(JSON.stringify({ token: 'sr_jwt_mock' }), { status: 200 })
      }
      if (url.endsWith('/orders/create/adhoc')) {
        return new Response(
          JSON.stringify({ order_id: 551100, shipment_id: 662200, status: 'NEW' }),
          { status: 200 },
        )
      }
      if (url.endsWith('/courier/assign/awb')) {
        return new Response(
          JSON.stringify({
            awb_assign_status: 1,
            response: {
              data: {
                awb_code: awbCode,
                courier_company_id: 42,
                courier_name: 'Delhivery Surface',
              },
            },
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/courier/generate/label')) {
        return new Response(JSON.stringify({ label_url: 'https://shiprocket.co/label/mock.pdf' }), {
          status: 200,
        })
      }
      return new Response(JSON.stringify({}), { status: 404 })
    }) as typeof fetch

    await connectToDatabase()
    try {
      await OrderModel.create({
        orderNumber,
        items: [{ slug: 'mini-premium-girls-hamper', name: "Mini Premium Girl's Hamper", price: 1099, quantity: 1 }],
        subtotal: 1099,
        shippingFee: 0,
        totalAmount: 1099,
        customer: {
          name: 'Zara Sheikh',
          uid: `uid_sr_${suffix}`,
          phone: '+919876543210',
          address: 'Bandra West',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400050',
        },
        paymentMethod: 'razorpay',
        paymentStatus: 'paid',
        dispatchApproved: false,
        status: 'confirmed',
      })

      // Must block dispatch before manual admin approval
      await assert.rejects(
        () => createAndDispatchShiprocketShipment({ orderNumber }),
        /Manual dispatch approval is required/,
      )

      await approveOrderForDispatch(orderNumber)
      const shipment = await createAndDispatchShiprocketShipment({ orderNumber })
      assert.equal(shipment.awbCode, awbCode)
      assert.equal(shipment.courierName, 'Delhivery Surface')
      assert.equal(shipment.status, 'awb-assigned')

      const rawHookBody = JSON.stringify({
        event_id: `sr_evt_${suffix}`,
        awb: awbCode,
        order_id: orderNumber,
        current_status: 'DELIVERED',
        scans: [{ date: '2026-12-06', activity: 'Delivered to recipient', location: 'Mumbai', status: 'DLVD' }],
      })

      await assert.rejects(
        () => processShiprocketWebhook({ rawBody: rawHookBody, tokenHeader: 'wrong' }),
        /Invalid Shiprocket webhook token/,
      )

      const firstHook = await processShiprocketWebhook({
        rawBody: rawHookBody,
        tokenHeader: 'sr_hook_live_test',
      })
      assert.equal(firstHook.duplicate, false)
      assert.equal(firstHook.handled, true)
      assert.equal(firstHook.status, 'delivered')

      const finalOrder = await OrderModel.findOne({ orderNumber }).lean()
      assert.equal(finalOrder?.status, 'delivered')
      assert.equal(finalOrder?.shipmentStatus, 'delivered')

      const secondHook = await processShiprocketWebhook({
        rawBody: rawHookBody,
        tokenHeader: 'sr_hook_live_test',
      })
      assert.equal(secondHook.duplicate, true)
    } finally {
      clearShiprocketTokenCache()
      globalThis.fetch = prevFetch
      process.env.SHIPROCKET_EMAIL = prevEmail
      process.env.SHIPROCKET_PASSWORD = prevPass
      process.env.SHIPROCKET_WEBHOOK_TOKEN = prevHook
      await Promise.all([
        OrderModel.deleteOne({ orderNumber }),
        ShipmentModel.deleteOne({ orderNumber }),
        WebhookEventModel.deleteOne({ provider: 'shiprocket', eventId: `sr_evt_${suffix}` }),
        AdminAuditLogModel.deleteMany({ entityId: orderNumber }),
      ])
      await mongoose.disconnect()
    }
  },
)
