import 'server-only'
import { isShiprocketEnabled } from '@/config/env'
import type { Order } from '@/types/order'

const SHIPROCKET_BASE = 'https://apiv2.shiprocket.in/v1/external'

let cachedToken: { token: string; expiresAt: number } | null = null

async function getShiprocketToken(): Promise<string> {
  if (!isShiprocketEnabled()) {
    throw new Error('Shiprocket credentials (SHIPROCKET_EMAIL, SHIPROCKET_PASSWORD) are not configured.')
  }
  const now = Date.now()
  if (cachedToken && cachedToken.expiresAt > now + 60_000) {
    return cachedToken.token
  }

  const res = await fetch(`${SHIPROCKET_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.SHIPROCKET_EMAIL!.trim(),
      password: process.env.SHIPROCKET_PASSWORD!.trim(),
    }),
    cache: 'no-store',
  })

  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Shiprocket auth failed (${res.status}): ${body.slice(0, 200)}`)
  }

  const data = (await res.json()) as { token?: string }
  if (!data?.token) {
    throw new Error('Shiprocket auth response did not include a token.')
  }

  // Shiprocket bearer tokens remain valid up to 10 days; refresh conservatively every 6 hours.
  cachedToken = { token: data.token, expiresAt: now + 6 * 60 * 60 * 1000 }
  return data.token
}

export type ShiprocketCreateResult =
  | {
      ok: true
      shiprocketOrderId: string
      shiprocketShipmentId: string
      awbCode?: string
      courierName?: string
      trackingStatus?: string
    }
  | { ok: false; message: string }

/**
 * Manually registers an already-confirmed prepaid order inside the client's Shiprocket
 * account for studio dispatch & label management. Does NOT auto-assign drivers or routes.
 */
export async function createShiprocketOrder(order: Order): Promise<ShiprocketCreateResult> {
  try {
    const token = await getShiprocketToken()
    const pickupLocation = process.env.SHIPROCKET_PICKUP_LOCATION?.trim() || 'Primary'
    const fullName = (order.customer.name || 'Bloom Blossom Customer').trim()
    const [firstName, ...rest] = fullName.split(/\s+/)
    const lastName = rest.join(' ') || 'Customer'
    const rawDigits = (order.customer.phone || '').replace(/\D/g, '')
    const phone = rawDigits.length >= 10 ? rawDigits.slice(-10) : '9999999999'

    const payload = {
      order_id: order.orderNumber,
      order_date: new Date(order.createdAt).toISOString().slice(0, 16).replace('T', ' '),
      pickup_location: pickupLocation,
      billing_customer_name: firstName,
      billing_last_name: lastName,
      billing_address: order.customer.address || 'Studio Pickup / Delivery Address',
      billing_city: order.customer.city || 'Thane',
      billing_pincode: order.customer.pincode || '400612',
      billing_state: 'Maharashtra',
      billing_country: 'India',
      billing_phone: phone,
      shipping_is_billing: true,
      order_items: order.items.map((item) => ({
        name: item.name.slice(0, 120),
        sku: item.slug.slice(0, 50),
        units: Math.max(1, Number(item.quantity) || 1),
        selling_price: Math.max(1, Number(item.price) || 1),
      })),
      payment_method: 'Prepaid',
      sub_total: Math.max(1, Number(order.totalAmount ?? order.subtotal) || 1),
      length: 25,
      breadth: 25,
      height: 20,
      weight: 0.8,
    }

    const res = await fetch(`${SHIPROCKET_BASE}/orders/create/adhoc`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      cache: 'no-store',
    })

    const data = (await res.json().catch(() => null)) as {
      order_id?: number | string
      shipment_id?: number | string
      awb_code?: string
      courier_name?: string
      status?: string
      message?: string
      errors?: Record<string, string[]>
    } | null

    if (!res.ok || !data?.order_id) {
      const detail =
        data?.message ||
        (data?.errors ? Object.values(data.errors).flat().join(', ') : '') ||
        `HTTP ${res.status}`
      return { ok: false, message: `Shiprocket error: ${detail}` }
    }

    return {
      ok: true,
      shiprocketOrderId: String(data.order_id),
      shiprocketShipmentId: data.shipment_id ? String(data.shipment_id) : '',
      ...(data.awb_code ? { awbCode: String(data.awb_code) } : {}),
      ...(data.courier_name ? { courierName: String(data.courier_name) } : {}),
      ...(data.status ? { trackingStatus: String(data.status) } : {}),
    }
  } catch (err) {
    console.error('[shiprocket] createShiprocketOrder error:', err)
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to connect to Shiprocket.',
    }
  }
}

export type ShiprocketTrackActivity = {
  date: string
  status: string
  activity: string
  location: string
}

export type ShiprocketTrackResult =
  | {
      ok: true
      awbCode?: string
      courierName?: string
      currentStatus: string
      trackingUrl?: string
      etd?: string
      activities: ShiprocketTrackActivity[]
    }
  | { ok: false; message: string }

/**
 * Fetches live tracking checkpoints from Shiprocket by AWB code or Shipment ID.
 */
export async function trackShiprocketShipment(params: {
  awbCode?: string
  shipmentId?: string
}): Promise<ShiprocketTrackResult> {
  const awb = params.awbCode?.trim()
  const shipmentId = params.shipmentId?.trim()
  if (!awb && !shipmentId) {
    return { ok: false, message: 'No Shiprocket AWB code or shipment ID saved on this order.' }
  }

  try {
    const token = await getShiprocketToken()
    const endpoint = awb
      ? `${SHIPROCKET_BASE}/courier/track/awb/${encodeURIComponent(awb)}`
      : `${SHIPROCKET_BASE}/courier/track/shipment/${encodeURIComponent(shipmentId!)}`

    const res = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })

    const raw = (await res.json().catch(() => null)) as Record<string, unknown> | null
    if (!res.ok || !raw) {
      return { ok: false, message: `Shiprocket tracking lookup failed (${res.status}).` }
    }

    const trackingData =
      (raw.tracking_data as Record<string, unknown> | undefined) ||
      ((raw[shipmentId || ''] as Record<string, unknown> | undefined)?.tracking_data as
        | Record<string, unknown>
        | undefined)

    if (!trackingData || Number(trackingData.track_status ?? 1) === 0) {
      const msg =
        (typeof trackingData?.error === 'string' && trackingData.error) ||
        'Tracking updates are not yet active in Shiprocket for this shipment.'
      return { ok: false, message: msg }
    }

    const shipmentTrack = Array.isArray(trackingData.shipment_track)
      ? (trackingData.shipment_track[0] as Record<string, unknown> | undefined)
      : undefined

    const rawActivities = Array.isArray(trackingData.shipment_track_activities)
      ? (trackingData.shipment_track_activities as Array<Record<string, unknown>>)
      : []

    return {
      ok: true,
      awbCode: shipmentTrack?.awb_code ? String(shipmentTrack.awb_code) : awb,
      courierName: shipmentTrack?.courier_name ? String(shipmentTrack.courier_name) : undefined,
      currentStatus: String(
        shipmentTrack?.current_status || trackingData.shipment_status || 'In Transit',
      ),
      trackingUrl:
        typeof trackingData.track_url === 'string' && trackingData.track_url.startsWith('http')
          ? trackingData.track_url
          : undefined,
      etd: typeof trackingData.etd === 'string' ? trackingData.etd : undefined,
      activities: rawActivities.slice(0, 12).map((act) => ({
        date: String(act.date ?? ''),
        status: String(act.status ?? ''),
        activity: String(act.activity ?? ''),
        location: String(act.location ?? ''),
      })),
    }
  } catch (err) {
    console.error('[shiprocket] trackShiprocketShipment error:', err)
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to fetch live Shiprocket tracking.',
    }
  }
}
