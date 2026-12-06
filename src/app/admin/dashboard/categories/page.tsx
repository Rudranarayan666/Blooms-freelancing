import Image from 'next/image'
import Link from 'next/link'
import { ExternalLink, Pencil, Tag } from 'lucide-react'
import { getAllProductsForAdmin, getCategories } from '@/server/services/catalog-service'
import { PageHeader } from '@/features/admin/components/page-header'
import { CategoryForm } from '@/features/admin/components/category-form'
import { DeleteButton } from '@/features/admin/components/delete-button'
import { deleteCategory } from '../actions'
import { requireAdminSession } from '@/server/auth/admin-auth'

export const dynamic = 'force-dynamic'

export default async function CategoriesAdminPage() {
  await requireAdminSession()
  const [categories, products] = await Promise.all([getCategories(), getAllProductsForAdmin()])

  return (
    <div>
      <PageHeader
        title="Manage Categories"
        description="Rename, reorder, upload thumbnails, add, or remove collections across the store."
        action={<CategoryForm />}
      />

      <ul className="flex flex-col gap-2">
        {categories.map((c) => {
          const count = products.filter(
            (p) => p.active !== false && p.categories.includes(c.slug),
          ).length
          return (
            <li
              key={c.slug}
              className="flex items-center gap-3 rounded-lg border border-border bg-card p-4"
            >
              {c.icon ? (
                <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-border bg-muted/40">
                  <Image src={c.icon} alt="" fill className="object-cover" sizes="40px" />
                </span>
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40">
                  <Tag className="h-4 w-4 text-muted-foreground" aria-hidden />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-medium text-foreground">{c.label}</p>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                    Order: {c.order ?? 0}
                  </span>
                </div>
                <p className="truncate text-sm text-muted-foreground">
                  {count} active {count === 1 ? 'product' : 'products'} · /shop/{c.slug}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Link
                  href={`/shop/${c.slug}`}
                  target="_blank"
                  aria-label={`View ${c.name} collection`}
                  className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <ExternalLink className="h-4 w-4" />
                </Link>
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
        Changes save to MongoDB when connected. Lower display order numbers appear first.
      </p>
    </div>
  )
}
