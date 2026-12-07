import { Pencil, Tag } from 'lucide-react'
import { getCategories, getProducts } from '@/backend/catalog/catalog-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { CategoryForm } from '@/frontend/features/admin/components/category-form'
import { DeleteButton } from '@/frontend/features/admin/components/delete-button'
import { deleteCategory } from '../actions'
import { requireAdminSession } from '@/backend/auth/admin-auth'

export const dynamic = 'force-dynamic'

export default async function CategoriesAdminPage() {
  await requireAdminSession()
  const [categories, products] = await Promise.all([getCategories(), getProducts()])

  return (
    <div>
      <PageHeader
        title="Manage Categories"
        description="Rename, add, or remove the categories shown across the store."
        action={<CategoryForm />}
      />

      <ul className="flex flex-col gap-2">
        {categories.map((c) => {
          const count = products.filter((p) => p.categories.includes(c.slug)).length
          return (
            <li
              key={c.slug}
              className="flex items-center gap-3 rounded-lg border border-border bg-card p-4"
            >
              <Tag className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-foreground">{c.label}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {count} {count === 1 ? 'product' : 'products'} · /{c.slug}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <CategoryForm
                  category={c}
                  trigger={
                    <button
                      type="button"
                      aria-label={`Edit ${c.name}`}
                      className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  }
                />
                <DeleteButton label={c.name} onDelete={deleteCategory.bind(null, c.slug)} />
              </div>
            </li>
          )
        })}
      </ul>

      <p className="mt-4 text-xs text-muted-foreground">
        Changes save to MongoDB when connected. In preview, categories are read-only seed data.
      </p>
    </div>
  )
}
