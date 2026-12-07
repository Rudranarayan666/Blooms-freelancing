import { requireAdminSession } from '@/backend/auth/admin-auth'
import { getLiveSiteSettings } from '@/backend/catalog/pricing-service'
import { getRecentAuditLogs } from '@/backend/admin/audit-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { SettingsForm } from '@/frontend/features/admin/components/settings-form'

export const dynamic = 'force-dynamic'

export default async function SettingsAdminPage() {
  await requireAdminSession()
  const [settings, logs] = await Promise.all([getLiveSiteSettings(), getRecentAuditLogs(15)])

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader
        title="Business Settings"
        description="Persisted contact info, shipping zone pricing, free-delivery thresholds, and storefront controls."
      />

      <SettingsForm initial={settings} />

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
