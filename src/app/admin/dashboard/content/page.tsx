import { getSiteContent } from '@/backend/catalog/catalog-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { ContentForm } from '@/frontend/features/admin/components/content-form'
import { requireAdminSession } from '@/backend/auth/admin-auth'

export const dynamic = 'force-dynamic'

export default async function ContentAdminPage() {
  await requireAdminSession()
  const content = await getSiteContent()

  return (
    <div>
      <PageHeader
        title="Edit Homepage & About Text"
        description="Update the copy shown on your homepage and About page."
      />
      <ContentForm content={content} />
      <p className="mt-4 max-w-2xl text-xs text-muted-foreground">
        Text edits save to MongoDB when connected and appear across the live site instantly.
      </p>
    </div>
  )
}
