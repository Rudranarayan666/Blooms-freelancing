import { Reveal } from '@/components/shared/reveal'
import { cn } from '@/lib/utils'

export function SectionHeading({
  title,
  subtitle,
  center = true,
  className,
}: {
  title: string
  subtitle?: string
  center?: boolean
  className?: string
}) {
  return (
    <Reveal className={cn(center && 'text-center', className)}>
      <div className={cn('mx-auto flex flex-col gap-3', center && 'items-center')}>
        <span className="h-0.5 w-12 rounded-full bg-gold" />
        <h2 className="font-serif text-3xl font-semibold tracking-tight text-foreground md:text-4xl text-balance">
          {title}
        </h2>
        {subtitle && (
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground text-pretty">
            {subtitle}
          </p>
        )}
      </div>
    </Reveal>
  )
}
