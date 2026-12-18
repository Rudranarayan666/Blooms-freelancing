import { isShiprocketEnabled, isShiprocketWebhookEnabled } from '@/backend/config/env'
import { safeCompareStrings } from '@/backend/security/hmac-token'
import { AppError } from '@/backend/http/api-response'

const SHIPROCKET_API_BASE = 'https://apiv2.shiprocket.in/v1/external'

type CachedToken = {
  token: string
  expiresAt: number
}

let cachedAuth: CachedToken | null = null
let inflightAuth: Promise<string> | null = null

export function clearShiprocketTokenCache() {
  cachedAuth = null
}

function getShiprocketCredentials() {
  if (!isShiprocketEnabled()) {
    throw new AppError('Shiprocket credentials are not configured.', 503, 'SHIPROCKET_NOT_CONFIGURED')
  }
  return {
    email: process.env.SHIPROCKET_EMAIL!.trim(),
    password: process.env.SHIPROCKET_PASSWORD!.trim(),
  }
}

export async function authenticateShiprocket(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedAuth && cachedAuth.expiresAt > Date.now()) {
    return cachedAuth.token
  }
  if (!forceRefresh && inflightAuth) {
    return inflightAuth
  }

  const authPromise = (async () => {
    const { email, password } = getShiprocketCredentials()
    const res = await fetch(`${SHIPROCKET_API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(12_000),
    })

    const data = (await res.json().catch(() => null)) as { token?: string; message?: string } | null
    if (!res.ok || !data?.token) {
      throw new AppError(
        data?.message || `Shiprocket authentication failed (${res.status})`,
        res.status >= 500 ? 502 : 401,
        'SHIPROCKET_AUTH_FAILED',
      )
    }

    // Shiprocket tokens remain valid 10 days; refresh every 8 days proactively
    cachedAuth = {
      token: data.token,
      expiresAt: Date.now() + 8 * 24 * 60 * 60 * 1000,
    }
    return data.token
  })()

  inflightAuth = authPromise
  try {
    return await authPromise
  } finally {
    if (inflightAuth === authPromise) {
      inflightAuth = null
    }
  }
}

async function shiprocketRequest<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  const token = await authenticateShiprocket(retried)
  const res = await fetch(`${SHIPROCKET_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  })

  if (res.status === 401 && !retried) {
    clearShiprocketTokenCache()
    return shiprocketRequest<T>(path, init, true)
  }

  const data = (await res.json().catch(() => null)) as
    | (T & { message?: string; errors?: unknown })
    | null

  if (!res.ok || !data) {
    const msg = data?.message || `Shiprocket API error (${res.status})`
    throw new AppError(msg, res.status >= 500 ? 502 : 400, 'SHIPROCKET_API_ERROR')
  }

  return data
}

export type ShiprocketCourierOption = {
  courier_company_id: number
  courier_name: string
  rate: number
  etd?: string
  estimated_delivery_days?: string
}

export async function checkCourierServiceability(params: {
  pickupPincode: string
  deliveryPincode: string
  weightKg: number
}): Promise<{ serviceable: boolean; couriers: ShiprocketCourierOption[] }> {
  const qs = new URLSearchParams({
    pickup_postcode: params.pickupPincode,
    delivery_postcode: params.deliveryPincode,
    weight: String(Math.max(0.25, params.weightKg)),
    cod: '0',
  })

  const res = await shiprocketRequest<{
    status?: number
    data?: { available_courier_companies?: ShiprocketCourierOption[] }
  }>(`/courier/serviceability/?${qs.toString()}`, { method: 'GET' })

  const couriers = res.data?.available_courier_companies ?? []
  return {
    serviceable: couriers.length > 0,
    couriers,
  }
}

export type CreateShiprocketOrderPayload = {
  order_id: string
  order_date: string
  pickup_location: string
  billing_customer_name: string
  billing_last_name?: string
  billing_address: string
  billing_city: string
  billing_pincode: string
  billing_state: string
  billing_country: string
  billing_email: string
  billing_phone: string
  shipping_is_billing: boolean
  order_items: Array<{
    name: string
    sku: string
    units: number
    selling_price: number
  }>
  payment_method: 'Prepaid'
  sub_total: number
  total_discount?: number
  shipping_charges?: number
  length: number
  breadth: number
  height: number
  weight: number
}

export type CreateShiprocketOrderResponse = {
  order_id: number
  shipment_id: number
  status?: string
  status_code?: number
}

export async function createShiprocketAdhocOrder(
  payload: CreateShiprocketOrderPayload,
): Promise<CreateShiprocketOrderResponse> {
  const res = await shiprocketRequest<CreateShiprocketOrderResponse>('/orders/create/adhoc', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  if (!res.order_id || !res.shipment_id) {
    throw new AppError('Shiprocket did not return order/shipment IDs.', 502, 'SHIPROCKET_INVALID_RESPONSE')
  }
  return res
}

export type AssignAwbResponse = {
  awb_assign_status?: number
  response?: {
    data?: {
      awb_code?: string
      courier_company_id?: number
      courier_name?: string
    }
  }
}

export async function assignShiprocketAwb(params: {
  shipmentId: number
  courierId?: number
}) {
  const res = await shiprocketRequest<AssignAwbResponse>('/courier/assign/awb', {
    method: 'POST',
    body: JSON.stringify({
      shipment_id: params.shipmentId,
      ...(params.courierId ? { courier_id: params.courierId } : {}),
    }),
  })
  const awbData = res.response?.data
  if (!awbData?.awb_code) {
    throw new AppError('Shiprocket AWB assignment returned no AWB code.', 502, 'SHIPROCKET_AWB_FAILED')
  }
  return {
    awbCode: awbData.awb_code,
    courierCompanyId: awbData.courier_company_id,
    courierName: awbData.courier_name ?? '',
  }
}

export async function generateShiprocketLabel(shipmentIds: number[]): Promise<string | undefined> {
  const res = await shiprocketRequest<{ label_url?: string }>('/courier/generate/label', {
    method: 'POST',
    body: JSON.stringify({ shipment_id: shipmentIds }),
  })
  return res.label_url
}

export type ShiprocketTrackResult = {
  tracking_data?: {
    track_status?: number
    shipment_status?: number
    track_url?: string
    shipment_track?: Array<{
      awb_code?: string
      courier_name?: string
      current_status?: string
      edd?: string
    }>
    shipment_track_activities?: Array<{
      date?: string
      status?: string
      activity?: string
      location?: string
    }>
  }
}

export async function trackShiprocketByAwb(awb: string): Promise<ShiprocketTrackResult> {
  return shiprocketRequest<ShiprocketTrackResult>(
    `/courier/track/awb/${encodeURIComponent(awb)}`,
    { method: 'GET' },
  )
}

export async function cancelShiprocketOrders(shiprocketOrderIds: number[]) {
  return shiprocketRequest<{ status?: number; message?: string }>('/orders/cancel', {
    method: 'POST',
    body: JSON.stringify({ ids: shiprocketOrderIds }),
  })
}

export function verifyShiprocketWebhookToken(headerToken: string | null | undefined): boolean {
  if (!isShiprocketWebhookEnabled() || !headerToken) return false
  return safeCompareStrings(headerToken.trim(), process.env.SHIPROCKET_WEBHOOK_TOKEN!.trim())
}
