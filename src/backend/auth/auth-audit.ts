import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { AuthAuditLogModel } from '@/backend/database/models'

export type AuthAuditEvent =
  | 'otp_sent'
  | 'otp_resent'
  | 'otp_verified'
  | 'otp_verify_failed'
  | 'otp_locked'
  | 'email_otp_sent'
  | 'email_otp_resent'
  | 'email_otp_verified'
  | 'email_otp_verify_failed'
  | 'email_otp_locked'
  | 'email_monthly_cap_reached'
  | 'password_reset_success'
  | 'rate_limited'
  | 'turnstile_rejected'
  | 'sms_monthly_cap_reached'
  | 'google_auth_rejected'
  | 'google_linked'
  | 'google_link_conflict'
  | 'session_created'
  | 'session_revoked'
  | 'blocked_login_attempt'
  | 'login_success'
  | 'login_failed'
  | 'logout'
  | 'logout_all'
  | 'profile_completed'
  | 'abuse_spike'

const IP_SPIKE_THRESHOLD_15M = 12
const GLOBAL_SPIKE_THRESHOLD_15M = 40

export function maskEmailAddress(raw: string | undefined | null): string {
  const email = (raw || '').trim()
  const at = email.indexOf('@')
  if (at <= 0) return ''
  const local = email.slice(0, at)
  const domain = email.slice(at + 1)
  if (!domain) return ''
  return `${local[0]}***@${domain}`
}

export async function logAuthEvent(params: {
  event: AuthAuditEvent
  uid?: string
  phoneMasked?: string
  emailMasked?: string
  phoneHash?: string
  ip?: string
  reason?: string
  metadata?: Record<string, unknown>
}): Promise<void> {
  if (!isDbEnabled()) return
  try {
    await connectToDatabase()
    await AuthAuditLogModel.create({
      event: params.event,
      uid: params.uid || '',
      phoneMasked: params.phoneMasked || '',
      emailMasked: params.emailMasked || '',
      phoneHash: params.phoneHash || '',
      ip: params.ip || '',
      reason: (params.reason || '').slice(0, 200),
      metadata: params.metadata,
    })
  } catch (err) {
    console.error('[auth-audit] failed to record event:', (err as Error)?.message || 'unknown')
  }
}

/**
 * Checks recent auth failures/rate-limits for suspicious spikes and emits an
 * `abuse_spike` audit entry at most once per 15 minutes per IP/global bucket.
 */
export async function checkAndRecordAuthSpike(ip: string): Promise<void> {
  if (!isDbEnabled()) return
  try {
    await connectToDatabase()
    const since = new Date(Date.now() - 15 * 60 * 1000)
    const noisyEvents: AuthAuditEvent[] = [
      'otp_verify_failed',
      'otp_locked',
      'email_otp_verify_failed',
      'email_otp_locked',
      'email_monthly_cap_reached',
      'login_failed',
      'rate_limited',
      'turnstile_rejected',
      'google_auth_rejected',
    ]

    const [ipCount, globalCount, recentIpSpike] = await Promise.all([
      ip
        ? AuthAuditLogModel.countDocuments({ ip, event: { $in: noisyEvents }, createdAt: { $gte: since } })
        : Promise.resolve(0),
      AuthAuditLogModel.countDocuments({ event: { $in: noisyEvents }, createdAt: { $gte: since } }),
      AuthAuditLogModel.exists({
        event: 'abuse_spike',
        ...(ip ? { ip } : {}),
        createdAt: { $gte: since },
      }),
    ])

    if (!recentIpSpike && (ipCount >= IP_SPIKE_THRESHOLD_15M || globalCount >= GLOBAL_SPIKE_THRESHOLD_15M)) {
      console.warn(
        `[security-alert] Customer auth spike detected (ipFailures15m=${ipCount}, globalFailures15m=${globalCount})`,
      )
      await AuthAuditLogModel.create({
        event: 'abuse_spike',
        ip: ip || 'global',
        reason:
          ipCount >= IP_SPIKE_THRESHOLD_15M
            ? `High auth failure/rate-limit volume from single IP (${ipCount} in 15m)`
            : `High global auth failure/rate-limit volume (${globalCount} in 15m)`,
        metadata: { ipCount, globalCount },
      })
    }
  } catch {
    // non-fatal observability helper
  }
}

export type AuthSecurityAlertSummary = {
  spikes24h: number
  failures1h: number
  lockedPhones24h: number
  latestSpikeAt?: string
  latestSpikeReason?: string
}

export async function getAuthSecurityAlertsSummary(): Promise<AuthSecurityAlertSummary> {
  if (!isDbEnabled()) {
    return { spikes24h: 0, failures1h: 0, lockedPhones24h: 0 }
  }
  await connectToDatabase()
  const now = Date.now()
  const dayAgo = new Date(now - 24 * 60 * 60 * 1000)
  const hourAgo = new Date(now - 60 * 60 * 1000)

  const [spikes24h, failures1h, lockedPhones24h, latestSpike] = await Promise.all([
    AuthAuditLogModel.countDocuments({ event: 'abuse_spike', createdAt: { $gte: dayAgo } }),
    AuthAuditLogModel.countDocuments({
      event: {
        $in: [
          'otp_verify_failed',
          'email_otp_verify_failed',
          'login_failed',
          'rate_limited',
          'turnstile_rejected',
        ],
      },
      createdAt: { $gte: hourAgo },
    }),
    AuthAuditLogModel.countDocuments({
      event: { $in: ['otp_locked', 'email_otp_locked'] },
      createdAt: { $gte: dayAgo },
    }),
    AuthAuditLogModel.findOne({ event: 'abuse_spike', createdAt: { $gte: dayAgo } })
      .sort({ createdAt: -1 })
      .select('reason createdAt')
      .lean<{ reason?: string; createdAt?: Date }>(),
  ])

  return {
    spikes24h,
    failures1h,
    lockedPhones24h,
    ...(latestSpike?.createdAt ? { latestSpikeAt: new Date(latestSpike.createdAt).toISOString() } : {}),
    ...(latestSpike?.reason ? { latestSpikeReason: latestSpike.reason } : {}),
  }
}
