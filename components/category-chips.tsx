'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { categories as seedCategories, type Category } from '@/lib/categories'
import { cn } from '@/lib/utils'

type CategoryChipsProps = {
  /** slug of active category, if any */
  active?: string
  /** When provided, chips call this instead of navigating (used on /shop). */
  onSelect?: (slug: string | null) => void
  /** Live categories from the database; falls back to the bundled seed set. */
  categories?: Category[]
  className?: string
}

export function CategoryChips({
  active,
  onSelect,
  categories = seedCategories,
  className,
}: CategoryChipsProps) {
  const router = useRouter()

  const handleMobileChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value
    if (val === 'all') {
      if (onSelect) onSelect(null)
      else router.push('/shop')
    } else {
      if (onSelect) onSelect(val)
      else router.push(`/shop/${val}`)
    }
  }

  return (
    <div className={cn('px-4 md:px-8', className)}>
      {/* Mobile dropdown */}
      <div className="md:hidden">
        <select
          className="w-full rounded-lg border border-input bg-card px-4 py-3 text-base text-foreground shadow-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
          value={active || 'all'}
          onChange={handleMobileChange}
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {/* Desktop chips */}
      <div className="hidden md:block">
        <div className="no-scrollbar overflow-x-auto">
          <div className="flex w-max gap-2.5">
            {onSelect && (
              <button
                onClick={() => onSelect(null)}
                className={cn(
                  'whitespace-nowrap flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-colors',
                  !active
                    ? 'border-brand bg-brand text-primary-foreground'
                    : 'border-border bg-card text-foreground/80 hover:border-brand hover:text-brand',
                )}
              >
                All
              </button>
            )}
            {categories.map((c) => {
              const isActive = active === c.slug
              const classes = cn(
                'whitespace-nowrap flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'border-brand bg-brand text-primary-foreground'
                  : 'border-border bg-card text-foreground/80 hover:border-brand hover:text-brand',
              )
              const content = (
                <>
                  {c.icon && (
                    <Image
                      src={c.icon}
                      alt=""
                      width={16}
                      height={16}
                      className={cn("object-contain", isActive ? "brightness-0 invert" : "")}
                    />
                  )}
                  <span>{c.label}</span>
                </>
              )

              if (onSelect) {
                return (
                  <button key={c.slug} onClick={() => onSelect(c.slug)} className={classes}>
                    {content}
                  </button>
                )
              }
              return (
                <Link key={c.slug} href={`/shop/${c.slug}`} className={classes}>
                  {content}
                </Link>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
