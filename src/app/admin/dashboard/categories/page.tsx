import { getAllProductsForAdmin, getCategories } from '@/backend/catalog/catalog-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { CategoryForm } from '@/frontend/features/admin/components/category-form'
import { CategoriesAdminClient } from '@/frontend/features/admin/components/categories-admin-client'
import { requireAdminSession } from '@/backend/auth/admin-auth'

export const dynamic = 'force-dynamic'

export default async function CategoriesAdminPage() {
  await requireAdminSession()
  const [categories, products] = await Promise.all([getCategories(), getAllProductsForAdmin()])

  const countsBySlug: Record<string, number> = {}
  for (const c of categories) {
    countsBySlug[c.slug] = products.filter(
      (p) => p.active !== false && p.categories.includes(c.slug),
    ).length
  }

  return (
    <div>
      <PageHeader
        title="Manage Categories"
        description="Rename, reorder with arrows, upload thumbnails, add, or remove collections across the store."
        action={<CategoryForm />}
      />

      <CategoriesAdminClient categories={categories} countsBySlug={countsBySlug} />

      <p className="mt-4 text-xs text-muted-foreground">
        Changes save to MongoDB when connected and immediately update navigation &amp; homepage tiles.
      </p>
    </div>
  )
}
