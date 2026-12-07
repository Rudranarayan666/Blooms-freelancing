import Link from 'next/link'
import { ChevronRight } from 'lucide-react'

export type BreadcrumbItem = {
  label: string
  href?: string
}

/** Shared page header band ensuring uniform breadcrumbs, eyebrow, spacing, and typography across subpages. */
export function PageHero({
  eyebrow,
  title,
  description,
  crumbs,
}: {
  eyebrow?: string
  title: string
  description?: string
  crumbs?: BreadcrumbItem[]
}) {
  return (
    <section className="border-b border-border/60 bg-blush py-7 md:py-10">
      <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
        {crumbs && crumbs.length > 0 && (
          <nav
            aria-label="Breadcrumb"
            className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
          >
            {crumbs.map((c, idx) => (
              <span key={`${c.label}-${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 && <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
                {c.href ? (
                  <Link href={c.href} className="hover:text-foreground">
                    {c.label}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground">{c.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}

        {eyebrow && (
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-plum">
            {eyebrow}
          </span>
        )}
        <h1 className="mt-1 text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
            {description}
          </p>
        )}
      </div>
    </section>
  )
}
