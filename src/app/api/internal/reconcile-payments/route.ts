import { apiError, apiSuccess } from '@/backend/http/api-response'
import { isDbEnabled } from '@/backend/config/env'
import { safeCompareStrings } from '@/backend/security/hmac-token'
import { reconcilePendingRazorpayOrders } from '@/backend/payment/payment-service'

export const dynamic = 'force-dynamic'

function extractBearerToken(req: Request): string {
  const auth = req.headers.get('authorization')?.trim() || ''
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim()
  }
  return ''
}

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) {
    return apiError('CRON_SECRET is not configured.', 503, 'CRON_NOT_CONFIGURED')
  }

  const provided = extractBearerToken(req)
  if (!provided || !safeCompareStrings(provided, secret)) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }

  if (!isDbEnabled()) {
    return apiSuccess({ scanned: 0, reconciledPaid: 0, expiredCancelled: 0, dbEnabled: false })
  }

  try {
    const summary = await reconcilePendingRazorpayOrders()
    return apiSuccess({ ...summary, dbEnabled: true })
  } catch (error) {
    console.error('[api/internal/reconcile-payments] error:', error)
    return apiError('Failed to reconcile stale payments', 500, 'RECONCILE_ERROR')
  }
}
