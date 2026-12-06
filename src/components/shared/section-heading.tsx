import Link from 'next/link'

export function SectionHeading({
  title,
  subtitle,
  center = false,
  viewAllHref,
}: {
  title: string
  subtitle?: string
  center?: boolean
  viewAllHref?: string
}) {
  return (
    <div
      className={
        center
          ? 'text-center'
          : 'flex items-baseline justify-between gap-4'
      }
    >
      <div>
        <h2 className="text-[22px] font-normal tracking-tight text-foreground sm:text-[26px]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1 text-sm text-muted-foreground sm:text-[15px]">
            {subtitle}
          </p>
        )}
      </div>
      {viewAllHref && !center && (
        <Link
          href={viewAllHref}
          className="shrink-0 text-sm font-medium text-foreground underline underline-offset-4 transition-colors hover:text-sale md:hidden"
        >
          View all
        </Link>
      )}
    </div>
  )
}
