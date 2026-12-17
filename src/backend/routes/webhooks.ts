import { isDbEnabled, isProduction } from '@/backend/config/env'
import { pingDatabase } from '@/backend/database/mongodb'
import { AppError, apiError, apiSuccess, jsonResponse } from '@/backend/http/api-response'
import { processRazorpayWebhook, reconcileExpiredOrders } from '@/backend/payment/payment-service'
import { safeCompareStrings } from '@/backend/security/hmac-token'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { processShiprocketWebhook } from '@/backend/shipping/shipment-service'

export async function handleRazorpayWebhook(req: Request): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`webhook_rzp_${ip}`, 300, 60 * 1000)
  if (!rl.allowed) return apiError('Too many webhook requests', 429, 'RATE_LIMITED')

  let rawBody: string
  try {
    rawBody = await req.text()
  } catch {
    return apiError('Unable to read webhook body', 400, 'INVALID_BODY')
  }

  if (Buffer.byteLength(rawBody, 'utf8') > 512 * 1024) {
    return apiError('Webhook payload too large', 413, 'PAYLOAD_TOO_LARGE')
  }

  const signature = req.headers.get('x-razorpay-signature')
  const eventIdHeader = req.headers.get('x-razorpay-event-id')

  try {
    const res = await processRazorpayWebhook({ rawBody, signature, eventIdHeader })
    return apiSuccess(res)
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/webhooks/razorpay] error:', error)
    return apiError('Webhook processing error', 500, 'WEBHOOK_ERROR')
  }
}

export async function handleShiprocketWebhook(req: Request): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`webhook_sr_${ip}`, 300, 60 * 1000)
  if (!rl.allowed) return apiError('Too many webhook requests', 429, 'RATE_LIMITED')

  let rawBody: string
  try {
    rawBody = await req.text()
  } catch {
    return apiError('Unable to read webhook body', 400, 'INVALID_BODY')
  }

  if (Buffer.byteLength(rawBody, 'utf8') > 512 * 1024) {
    return apiError('Webhook payload too large', 413, 'PAYLOAD_TOO_LARGE')
  }

  const tokenHeader = req.headers.get('x-api-key')

  try {
    const result = await processShiprocketWebhook({ rawBody, tokenHeader })
    return apiSuccess(result)
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/webhooks/shiprocket] error:', error)
    return apiError('Webhook processing failed', 500, 'WEBHOOK_ERROR')
  }
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.get('authorization')?.trim() || ''
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim()
  }
  return ''
}

export async function handleReconcilePayments(req: Request): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`internal_reconcile_${ip}`, 10, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many reconciliation requests', 429, 'RATE_LIMITED')

  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) return apiError('CRON_SECRET is not configured.', 503, 'CRON_NOT_CONFIGURED')

  const provided = extractBearerToken(req)
  if (!provided || !safeCompareStrings(provided, secret)) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }

  if (!isDbEnabled()) {
    return apiSuccess({ scanned: 0, reconciledPaid: 0, expiredCancelled: 0, dbEnabled: false })
  }

  try {
    const summary = await reconcileExpiredOrders()
    return apiSuccess({ ...summary, dbEnabled: true })
  } catch (error) {
    console.error('[api/internal/reconcile-payments] error:', error)
    return apiError('Failed to reconcile stale payments', 500, 'RECONCILE_ERROR')
  }
}

const HEALTH_PING_CACHE_TTL_MS = 3_000
let cachedDbPing: { uri: string; ok: boolean; checkedAt: number } | null = null
let inFlightDbPing: { uri: string; promise: Promise<boolean> } | null = null

async function cachedPingDatabase(): Promise<boolean> {
  const uri = process.env.MONGODB_URI?.trim() || ''
  const now = Date.now()
  if (cachedDbPing && cachedDbPing.uri === uri && now - cachedDbPing.checkedAt < HEALTH_PING_CACHE_TTL_MS) {
    return cachedDbPing.ok
  }
  if (inFlightDbPing && inFlightDbPing.uri === uri) {
    return inFlightDbPing.promise
  }
  const promise = pingDatabase()
    .then((ok) => {
      cachedDbPing = { uri, ok, checkedAt: Date.now() }
      return ok
    })
    .catch((error) => {
      console.error('[health] database ping failed:', error)
      cachedDbPing = { uri, ok: false, checkedAt: Date.now() }
      return false
    })
    .finally(() => {
      if (inFlightDbPing?.promise === promise) inFlightDbPing = null
    })
  inFlightDbPing = { uri, promise }
  return promise
}

export async function handleHealthCheck(): Promise<Response> {
  const dbConfigured = isDbEnabled()
  const dbConnected = dbConfigured ? await cachedPingDatabase() : false

  const healthy = isProduction() ? dbConfigured && dbConnected : !dbConfigured || dbConnected

  return jsonResponse(
    {
      ok: healthy,
      status: healthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      ...(!isProduction()
        ? {
            services: {
              database: dbConfigured ? (dbConnected ? 'connected' : 'unreachable') : 'disabled',
            },
          }
        : {}),
    },
    { status: healthy ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  )
}
