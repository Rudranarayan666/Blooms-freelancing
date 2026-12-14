import 'server-only'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { AdminAuditLogModel } from '@/backend/database/models'
import type { AdminAuditLogRecord } from '@/shared/types/commerce'

export async function logAdminAction(entry: {
  action: string
  entityType: string
  entityId: string
  summary: string
  actorRole?: string
  actorId?: string
  metadata?: Record<string, unknown>
  ip?: string
}) {
  if (!isDbEnabled()) return
  try {
    await connectToDatabase()
    await AdminAuditLogModel.create(entry)
  } catch (err) {
    console.warn('[audit] failed to write AdminAuditLog:', err)
  }
}

export async function getRecentAuditLogs(limit = 50): Promise<AdminAuditLogRecord[]> {
  if (!isDbEnabled()) return []
  await connectToDatabase()
  const docs = await AdminAuditLogModel.find()
    .sort({ createdAt: -1 })
    .limit(Math.min(200, Math.max(1, limit)))
    .lean()
  return docs.map((d) => ({
    id: String(d._id),
    action: d.action,
    entityType: d.entityType,
    entityId: d.entityId,
    summary: d.summary,
    ip: d.ip || undefined,
    createdAt: (d.createdAt ? new Date(d.createdAt) : new Date()).toISOString(),
  }))
}
