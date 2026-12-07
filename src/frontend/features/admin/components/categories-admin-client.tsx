'use client'

import { useState, useTransition } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowDown, ArrowUp, ExternalLink, Pencil, Tag } from 'lucide-react'
import { toast } from 'sonner'
import type { Category } from '@/shared/types/catalog'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { CategoryForm } from '@/frontend/features/admin/components/category-form'
import { DeleteButton } from '@/frontend/features/admin/components/delete-button'
import { deleteCategory, reorderCategories } from '@/app/admin/dashboard/actions'

export function CategoriesAdminClient({
  categories,
  countsBySlug,
}: {
  categories: Category[]
  countsBySlug: Record<string, number>
}) {
  const [list, setList] = useState(categories)
  const [prevProp, setPrevProp] = useState(categories)
  const [pending, startTransition] = useTransition()

  if (categories !== prevProp) {
    setPrevProp(categories)
    setList(categories)
  }

  function move(index: number, dir: -1 | 1) {
    const target = index + dir
    if (target < 0 || target >= list.length) return
    const next = [...list]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    setList(next)

    startTransition(async () => {
      const res = await reorderCategories(next.map((c) => c.slug))
      if (res.ok) toast.success(res.message)
      else {
        setList(categories)
        toast.error(res.message)
      }
    })
  }

  return (
    <ul className="flex flex-col gap-2">
      {list.map((c, idx) => {
        const count = countsBySlug[c.slug] ?? 0
        return (
          <li
            key={c.slug}
            className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4"
          >
            {c.icon ? (
              <span className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-border bg-muted/40">
                <Image
                  src={c.icon}
                  alt={c.name}
                  fill
                  unoptimized={isUnoptimizedImageSrc(c.icon)}
                  className="object-cover"
                  sizes="40px"
                />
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
                  #{idx + 1}
                </span>
              </div>
              <p className="truncate text-sm text-muted-foreground">
                {count} active {count === 1 ? 'product' : 'products'} · /shop/{c.slug}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={pending || idx === 0}
                onClick={() => move(idx, -1)}
                aria-label={`Move ${c.name} up`}
                className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={pending || idx === list.length - 1}
                onClick={() => move(idx, 1)}
                aria-label={`Move ${c.name} down`}
                className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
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
  )
}
