'use client'

import Link from 'next/link'
import type { Category } from '@/shared/types/catalog'
import { cn } from '@/frontend/lib/utils'

type CategoryChipsProps = {
  active?: string
  onSelect?: (slug: string | null) => void
  categories?: Category[]
  className?: string
}

export function CategoryChips({
  active,
  onSelect,
  categories = [],
  className,
}: CategoryChipsProps) {
  return (
    <div className={cn('mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10', className)}>
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
        {onSelect ? (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-full border px-4 py-1.5 text-xs font-medium transition-colors sm:text-sm',
              !active
                ? 'border-foreground bg-foreground text-white'
                : 'border-border bg-white text-foreground hover:border-foreground',
            )}
          >
            All Products
          </button>
        ) : (
          <Link
            href="/shop"
            className={cn(
              'shrink-0 whitespace-nowrap rounded-full border px-4 py-1.5 text-xs font-medium transition-colors sm:text-sm',
              !active
                ? 'border-foreground bg-foreground text-white'
                : 'border-border bg-white text-foreground hover:border-foreground',
            )}
          >
            All Products
          </Link>
        )}

        {categories.map((c) => {
          const isActive = active === c.slug
          const classes = cn(
            'shrink-0 whitespace-nowrap rounded-full border px-4 py-1.5 text-xs font-medium transition-colors sm:text-sm',
            isActive
              ? 'border-foreground bg-foreground text-white'
              : 'border-border bg-white text-foreground hover:border-foreground',
          )

          if (onSelect) {
            return (
              <button
                key={c.slug}
                type="button"
                onClick={() => onSelect(c.slug)}
                className={classes}
              >
                {c.name}
              </button>
            )
          }

          return (
            <Link key={c.slug} href={`/shop/${c.slug}`} className={classes}>
              {c.name}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
