'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Product } from '@/shared/types/catalog'
import { ProductCard } from './product-card'
import { cn } from '@/frontend/lib/utils'

export function ProductShelf({
  products,
  viewAllHref,
  staticDesktopCols,
  hideCardAction = false,
}: {
  products: Product[]
  viewAllHref: string
  staticDesktopCols?: 4 | 6
  hideCardAction?: boolean
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(1)

  if (products.length === 0) return null

  const totalPages = Math.max(1, products.length)

  function scrollByDir(dir: -1 | 1) {
    const el = trackRef.current
    if (!el) return
    const step = Math.max(260, el.clientWidth * 0.72)
    el.scrollBy({ left: dir * step, behavior: 'smooth' })
  }

  function handleScroll() {
    const el = trackRef.current
    if (!el || el.scrollWidth <= el.clientWidth) return
    const ratio = el.scrollLeft / Math.max(1, el.scrollWidth - el.clientWidth)
    setPage(Math.min(totalPages, Math.max(1, Math.round(ratio * (totalPages - 1)) + 1)))
  }

  return (
    <div>
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className={cn(
          'no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-smooth pb-1',
          staticDesktopCols === 6
            ? 'lg:grid lg:grid-cols-6 lg:gap-2.5 lg:overflow-visible'
            : staticDesktopCols === 4
              ? 'lg:grid lg:grid-cols-4 lg:gap-3 lg:overflow-visible'
              : 'sm:gap-3',
        )}
      >
        {products.map((product, i) => (
          <div
            key={product.slug}
            className={cn(
              'shrink-0 snap-start',
              staticDesktopCols
                ? 'w-[calc(46%-4px)] sm:w-[calc(31%-6px)] lg:w-auto'
                : 'w-[calc(46%-4px)] sm:w-[calc(31%-6px)] lg:w-[calc(25%-9px)]',
            )}
          >
            <ProductCard product={product} index={i} hideAction={hideCardAction} />
          </div>
        ))}
      </div>

      {/* Carousel counter bar (visible when horizontally scrollable) */}
      <div
        className={cn(
          'mt-4 flex items-center justify-center gap-4 text-xs text-muted-foreground',
          staticDesktopCols && 'lg:hidden',
        )}
      >
        <button
          type="button"
          aria-label="Previous products"
          onClick={() => scrollByDir(-1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-foreground/75 transition-colors hover:bg-white/70 hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="tabular-nums">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          aria-label="Next products"
          onClick={() => scrollByDir(1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-foreground/75 transition-colors hover:bg-white/70 hover:text-foreground"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Centered solid black View all pill */}
      <div className="mt-5 flex justify-center">
        <Link
          href={viewAllHref}
          className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-foreground px-7 py-2 text-sm font-medium text-white transition-colors hover:bg-black/85"
        >
          View all
        </Link>
      </div>
    </div>
  )
}
