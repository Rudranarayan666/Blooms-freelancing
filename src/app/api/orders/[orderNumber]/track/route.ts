import { NextResponse } from 'next/server'
import { isDbEnabled, isShiprocketEnabled } from '@/config/env'
import { getCustomerSession } from '@/server/auth/customer-auth'
import { getClientIp, rateLimit } from '@/server/security/rate-limit'
import { getCustomerOrderByNumber } from '@/server/services/order-service'
import { trackShiprocketShipment } from '@/server/integrations/shiprocket'
import { OrderModel } from '@/server/database/models'
import { connectToDatabase } from '@/server/database/mongodb'

export const dynamic = 'force-dynamic'

export async function GET(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
) {
  try {
    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!isDbEnabled()) {
      return NextResponse.json({ error: 'Order database not configured' }, { status: 503 })
    }

    const ip = getClientIp(req.headers)
    if (!rateLimit(`track_${session.uid}_${ip}`, 30, 5 * 60 * 1000)) {
      return NextResponse.json({ error: 'Too many tracking requests. Please wait a moment.' }, { status: 429 })
    }

    const { orderNumber } = await context.params
    const cleanOrderNumber = decodeURIComponent(orderNumber || '').trim().slice(0, 60)
    if (!cleanOrderNumber) {
      return NextResponse.json({ error: 'Missing order number' }, { status: 400 })
    }

    const order = await getCustomerOrderByNumber(cleanOrderNumber, session.uid, session.phone)
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 })
    }

    let live: Awaited<ReturnType<typeof trackShiprocketShipment>> | null = null
    if (isShiprocketEnabled() && (order.awbCode || order.shiprocketShipmentId)) {
      live = await trackShiprocketShipment({
        awbCode: order.awbCode,
        shipmentId: order.shiprocketShipmentId,
      })

      if (live.ok) {
        await connectToDatabase()
        await OrderModel.updateOne(
          { orderNumber: order.orderNumber },
          {
            $set: {
              ...(live.awbCode ? { awbCode: live.awbCode } : {}),
              ...(live.courierName ? { courierName: live.courierName } : {}),
              ...(live.trackingUrl ? { trackingUrl: live.trackingUrl } : {}),
              trackingStatus: live.currentStatus,
              lastTrackedAt: new Date(),
            },
          },
        )
      }
    }

    return NextResponse.json({
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.paymentStatus ?? 'pending',
      courierName: live?.ok ? live.courierName || order.courierName : order.courierName,
      awbCode: live?.ok ? live.awbCode || order.awbCode : order.awbCode,
      trackingUrl: live?.ok ? live.trackingUrl || order.trackingUrl : order.trackingUrl,
      trackingStatus: live?.ok ? live.currentStatus : order.trackingStatus,
      etd: live?.ok ? live.etd : undefined,
      activities: live?.ok ? live.activities : [],
      shiprocketConnected: isShiprocketEnabled(),
      message: live && !live.ok ? live.message : undefined,
    })
  } catch (error) {
    console.error('[orders/track] error:', error)
    return NextResponse.json({ error: 'Unable to retrieve tracking details' }, { status: 500 })
  }
}
