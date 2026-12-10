import 'server-only'
import { createHmac } from 'crypto'
import { isRazorpayEnabled, isRazorpayWebhookEnabled } from '@/backend/config/env'
import { safeCompareStrings } from '@/backend/security/hmac-token'
import { AppError } from '@/backend/http/api-response'

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1'

export type RazorpayOrderResponse = {
  id: string
  entity: 'order'
  amount: number
  amount_paid: number
  amount_due: number
  currency: string
  receipt: string
  status: 'created' | 'attempted' | 'paid'
  notes?: Record<string, string>
  created_at: number
}

export type RazorpayPaymentResponse = {
  id: string
  entity: 'payment'
  amount: number
  currency: string
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed'
  order_id: string | null
  method: string
  captured: boolean
  email?: string
  contact?: string
  error_code?: string | null
  error_description?: string | null
  amount_refunded?: number
}

export type RazorpayRefundResponse = {
  id: string
  entity: 'refund'
  amount: number
  currency: string
  payment_id: string
  status: 'pending' | 'processed' | 'failed'
  notes?: Record<string, string>
}

export function getRazorpayKeyId(): string {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim()
  if (!keyId) {
    throw new AppError('Razorpay key ID is not configured.', 503, 'RAZORPAY_NOT_CONFIGURED')
  }
  return keyId
}

function getRazorpayCredentials(): { keyId: string; keySecret: string } {
  if (!isRazorpayEnabled()) {
    throw new AppError('Razorpay credentials are not configured.', 503, 'RAZORPAY_NOT_CONFIGURED')
  }
  return {
    keyId: process.env.RAZORPAY_KEY_ID!.trim(),
    keySecret: process.env.RAZORPAY_KEY_SECRET!.trim(),
  }
}

function authHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`
}

async function razorpayRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { keyId, keySecret } = getRazorpayCredentials()
  const res = await fetch(`${RAZORPAY_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: authHeader(keyId, keySecret),
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(12_000),
  })

  const data = (await res.json().catch(() => null)) as
    | (T & { error?: { code?: string; description?: string } })
    | null

  if (!res.ok || !data) {
    const msg = data?.error?.description || `Razorpay API error (${res.status})`
    throw new AppError(msg, res.status >= 500 ? 502 : 400, 'RAZORPAY_API_ERROR')
  }

  return data
}

export async function createRazorpayOrder(params: {
  amountPaise: number
  currency?: string
  receipt: string
  notes?: Record<string, string>
}): Promise<RazorpayOrderResponse> {
  if (!Number.isInteger(params.amountPaise) || params.amountPaise < 100) {
    throw new AppError('Minimum Razorpay payment amount is ₹1 (100 paise).', 400, 'INVALID_AMOUNT')
  }
  return razorpayRequest<RazorpayOrderResponse>('/orders', {
    method: 'POST',
    body: JSON.stringify({
      amount: params.amountPaise,
      currency: params.currency ?? 'INR',
      receipt: params.receipt.slice(0, 40),
      notes: params.notes ?? {},
    }),
  })
}

export async function fetchRazorpayPayment(paymentId: string): Promise<RazorpayPaymentResponse> {
  return razorpayRequest<RazorpayPaymentResponse>(`/payments/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
  })
}

export async function fetchRazorpayOrderPayments(
  razorpayOrderId: string,
): Promise<{ items: RazorpayPaymentResponse[] }> {
  return razorpayRequest<{ items: RazorpayPaymentResponse[] }>(
    `/orders/${encodeURIComponent(razorpayOrderId)}/payments`,
    { method: 'GET' },
  )
}

export async function fetchRazorpayPaymentRefunds(
  paymentId: string,
): Promise<{ items: RazorpayRefundResponse[] }> {
  return razorpayRequest<{ items: RazorpayRefundResponse[] }>(
    `/payments/${encodeURIComponent(paymentId)}/refunds`,
    { method: 'GET' },
  )
}

/**
 * Captures an authorized payment. Razorpay rejects a second capture, so callers
 * must re-read the payment after a failure instead of assuming the worst.
 */
export async function captureRazorpayPayment(params: {
  paymentId: string
  amountPaise: number
  currency?: string
}): Promise<RazorpayPaymentResponse> {
  return razorpayRequest<RazorpayPaymentResponse>(
    `/payments/${encodeURIComponent(params.paymentId)}/capture`,
    {
      method: 'POST',
      body: JSON.stringify({
        amount: params.amountPaise,
        currency: params.currency ?? 'INR',
      }),
    },
  )
}

/**
 * Returns a captured payment, capturing an `authorized` one first.
 * Fails closed with AppError when the payment cannot be settled.
 */
export async function ensureRazorpayPaymentCaptured(
  payment: RazorpayPaymentResponse,
): Promise<RazorpayPaymentResponse> {
  if (payment.status === 'captured') return payment
  if (payment.status !== 'authorized') {
    throw new AppError(
      `Payment is in "${payment.status}" state and cannot be confirmed yet.`,
      409,
      'PAYMENT_NOT_CAPTURED',
    )
  }

  try {
    const captured = await captureRazorpayPayment({
      paymentId: payment.id,
      amountPaise: payment.amount,
      currency: payment.currency || 'INR',
    })
    if (captured.status === 'captured') return captured
  } catch (error) {
    // A concurrent capture (webhook or retry) rejects our call. Re-read below.
    console.warn('[razorpay] capture attempt returned an error; re-reading payment:', error)
  }

  const fresh = await fetchRazorpayPayment(payment.id)
  if (fresh.status === 'captured') return fresh
  throw new AppError(
    'Payment is authorized but not captured yet. The order will confirm automatically once Razorpay captures it.',
    409,
    'PAYMENT_AWAITING_CAPTURE',
  )
}

export async function refundRazorpayPayment(params: {
  paymentId: string
  amountPaise?: number
  notes?: Record<string, string>
}): Promise<RazorpayRefundResponse> {
  const payload: Record<string, unknown> = {
    speed: 'normal',
    ...(params.notes ? { notes: params.notes } : {}),
  }
  if (typeof params.amountPaise === 'number') {
    payload.amount = params.amountPaise
  }
  return razorpayRequest<RazorpayRefundResponse>(
    `/payments/${encodeURIComponent(params.paymentId)}/refund`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )
}

export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string
  razorpayPaymentId: string
  razorpaySignature: string
}): boolean {
  const { keySecret } = getRazorpayCredentials()
  const expected = createHmac('sha256', keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex')
  return safeCompareStrings(params.razorpaySignature.trim(), expected)
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
): boolean {
  if (!isRazorpayWebhookEnabled() || !signatureHeader) return false
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET!.trim()
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex')
  return safeCompareStrings(signatureHeader.trim(), expected)
}
