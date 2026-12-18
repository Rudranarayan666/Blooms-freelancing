'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import type { Category } from '@/shared/types/catalog'

export type CollectionTile = {
  category: Category
  image: string
}

export function CollectionsShowcase({ tiles }: { tiles: CollectionTile[] }) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(1)

  if (tiles.length === 0) return null

  const totalPages = Math.max(1, Math.ceil(tiles.length / 2))

  function scrollByDir(dir: -1 | 1) {
    const el = trackRef.current
    if (!el) return
    const step = Math.max(240, el.clientWidth * 0.7)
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
      {/* Mobile 2-tile slider + Desktop 5-col balanced grid */}
      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-smooth pb-1 md:grid md:grid-cols-3 md:gap-x-3 md:gap-y-5 md:overflow-visible lg:grid-cols-5"
      >
        {tiles.map(({ category, image }) => (
          <Link
            key={category.slug}
            href={`/shop/${category.slug}`}
            className="group w-[calc(46%-4px)] shrink-0 snap-start md:w-auto"
          >
            <div className="relative aspect-square w-full overflow-hidden bg-blush-soft">
              {image ? (
                <Image
                  src={image}
                  alt={category.name}
                  fill
                  loading="lazy"
                  unoptimized={isUnoptimizedImageSrc(image)}
                  sizes="(max-width: 767px) 46vw, (max-width: 1023px) 32vw, 19vw"
                  className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-plum/55">
                  <Sparkles className="h-7 w-7" strokeWidth={1.3} />
                  <span className="text-[11px] font-medium uppercase tracking-wider">Collection</span>
                </div>
              )}
            </div>
            <div className="mt-2.5 flex items-center gap-1.5 text-sm font-medium text-foreground sm:text-[15px]">
              <span className="truncate group-hover:underline">{category.name}</span>
              <ArrowRight
                className="h-3.5 w-3.5 shrink-0 text-foreground/75 transition-transform group-hover:translate-x-0.5"
                strokeWidth={1.6}
              />
            </div>
          </Link>
        ))}

        {/* Final balance tile -> Gift Finder */}
        <Link
          href="/gift-finder"
          className="group flex w-[calc(46%-4px)] shrink-0 snap-start flex-col md:w-auto"
        >
          <div className="flex aspect-square w-full flex-col items-center justify-center bg-gradient-to-br from-blush to-blush-banner p-4 text-center text-plum transition-colors group-hover:from-blush-banner group-hover:to-blush">
            <Sparkles className="h-7 w-7" strokeWidth={1.5} />
            <span className="mt-2 text-sm font-bold">Not sure what to pick?</span>
            <span className="mt-1 text-xs text-plum/80">Try Gift Finder</span>
          </div>
          <div className="mt-2.5 flex items-center gap-1.5 text-sm font-medium text-plum sm:text-[15px]">
            <span className="truncate group-hover:underline">Help me choose</span>
            <ArrowRight
              className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
              strokeWidth={1.6}
            />
          </div>
        </Link>
      </div>

      {/* Mobile slider controls */}
      <div className="mt-4 flex items-center justify-center gap-4 text-xs text-muted-foreground md:hidden">
        <button
          type="button"
          aria-label="Previous collections"
          onClick={() => scrollByDir(-1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-foreground/75 hover:bg-blush-soft"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="tabular-nums">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          aria-label="Next collections"
          onClick={() => scrollByDir(1)}
          className="flex h-8 w-8 items-center justify-center rounded-full text-foreground/75 hover:bg-blush-soft"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Desktop centered View all pill */}
      <div className="mt-7 hidden justify-center md:flex">
        <Link
          href="/shop"
          className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-foreground px-7 py-2 text-sm font-medium text-white transition-colors hover:bg-black/85"
        >
          View all
        </Link>
      </div>
    </div>
  )
}
