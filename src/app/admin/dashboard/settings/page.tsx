import { requireAdminSession } from '@/backend/auth/admin-auth'
import { getLiveSiteSettings } from '@/backend/catalog/pricing-service'
import { getRecentAuditLogs } from '@/backend/admin/audit-service'
import { listAdminUsersAdmin } from '@/backend/admin/admin-operations-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { SettingsForm } from '@/frontend/features/admin/components/settings-form'
import { AdminUsersPanel } from '@/frontend/features/admin/components/admin-users-panel'

export const dynamic = 'force-dynamic'

export default async function SettingsAdminPage() {
  const session = await requireAdminSession()
  const isOwner = session.adminRole === 'owner'
  const isPrivileged = session.adminRole === 'owner' || session.adminRole === 'admin'

  const [settings, logs, adminUsers] = await Promise.all([
    getLiveSiteSettings(),
    getRecentAuditLogs(20),
    isOwner ? listAdminUsersAdmin() : Promise.resolve([]),
  ])

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader
        title="Business Settings"
        description={`Signed in as ${session.adminId} (${session.adminRole}). Persisted store availability, shipping rules, feature controls, and audit log.`}
      />

      {isPrivileged ? (
        <SettingsForm initial={settings} />
      ) : (
        <div className="rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">
          Only Owner or Admin accounts can modify business settings, store availability modes, or feature flags.
        </div>
      )}

      {isOwner && <AdminUsersPanel users={adminUsers} />}

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Admin Audit Log</h2>
        {logs.length === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">No admin actions recorded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border text-xs">
            {logs.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-foreground">
                  <strong>{l.action}</strong> — {l.summary}
                </span>
                <span className="text-muted-foreground">
                  {new Date(l.createdAt).toLocaleString('en-IN')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
