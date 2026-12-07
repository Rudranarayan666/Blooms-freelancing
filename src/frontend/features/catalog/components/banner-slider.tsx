'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { cn } from '@/frontend/lib/utils'

/** Displays single or multi-slide promotional banners uploaded from Admin Content. */
export function BannerSlider({
  banners,
  altPrefix = 'Bloom Blossom showcase',
}: {
  banners: string[]
  altPrefix?: string
}) {
  const [index, setIndex] = useState(0)
  const count = banners.length

  useEffect(() => {
    if (count <= 1) return
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % count)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [count])

  if (count === 0) return null

  const activeIndex = index % count

  return (
    <section className="bg-white pt-4" aria-label="Promotional showcase">
      <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
        <div className="group relative aspect-[16/6] w-full overflow-hidden border border-border bg-blush-soft sm:aspect-[21/6]">
          <Image
            src={banners[activeIndex]}
            alt={`${altPrefix} ${count > 1 ? `(${activeIndex + 1} of ${count})` : ''}`.trim()}
            fill
            priority
            unoptimized={isUnoptimizedImageSrc(banners[activeIndex])}
            sizes="100vw"
            className="object-cover transition-opacity duration-300"
          />

          {count > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous banner"
                onClick={() => setIndex((prev) => (prev - 1 + count) % count)}
                className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-foreground shadow-sm transition-opacity hover:bg-white sm:opacity-0 sm:group-hover:opacity-100"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next banner"
                onClick={() => setIndex((prev) => (prev + 1) % count)}
                className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-foreground shadow-sm transition-opacity hover:bg-white sm:opacity-0 sm:group-hover:opacity-100"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1">
                {banners.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Show banner ${i + 1}`}
                    onClick={() => setIndex(i)}
                    className={cn(
                      'h-1.5 rounded-full transition-all',
                      i === activeIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/60 hover:bg-white/90',
                    )}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
