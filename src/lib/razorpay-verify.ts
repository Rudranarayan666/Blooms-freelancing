import { createHmac, timingSafeEqual } from 'crypto'

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB)
}

export function verifyRazorpayPaymentSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signature: string,
  secret: string,
): boolean {
  if (!razorpayOrderId || !razorpayPaymentId || !signature || !secret) return false
  const expected = createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex')
  return timingSafeHexEqual(signature.trim(), expected)
}

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  signature: string,
  webhookSecret: string,
): boolean {
  if (!rawBody || !signature || !webhookSecret) return false
  const expected = createHmac('sha256', webhookSecret).update(rawBody).digest('hex')
  return timingSafeHexEqual(signature.trim(), expected)
}
