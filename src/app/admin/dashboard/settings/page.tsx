import { PageHeader } from '@/features/admin/components/page-header'
import { SettingsForm } from '@/features/admin/components/settings-form'
import { requireAdminSession } from '@/server/auth/admin-auth'
import { getSiteContent } from '@/server/services/catalog-service'

export const dynamic = 'force-dynamic'

export default async function SettingsAdminPage() {
  await requireAdminSession()
  const content = await getSiteContent()

  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Settings"
        description="Persist store contact details, delivery fee rules, and display toggles to MongoDB."
      />
      <SettingsForm initial={content} />
    </div>
  )
}
