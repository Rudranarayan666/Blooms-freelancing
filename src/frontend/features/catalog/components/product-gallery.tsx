'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { ChevronLeft, ChevronRight, Gift, Search, X } from 'lucide-react'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { cn } from '@/frontend/lib/utils'

export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const gallery = images.filter(Boolean)
  const [active, setActive] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const safeActive = gallery.length > 0 ? Math.min(active, gallery.length - 1) : 0

  useEffect(() => {
    if (!zoomed) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomed(false)
      else if (gallery.length > 1 && e.key === 'ArrowLeft') {
        setActive((a) => (a - 1 + gallery.length) % gallery.length)
      } else if (gallery.length > 1 && e.key === 'ArrowRight') {
        setActive((a) => (a + 1) % gallery.length)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [zoomed, gallery.length])

  function prev() {
    setActive((a) => (a - 1 + gallery.length) % gallery.length)
  }

  function next() {
    setActive((a) => (a + 1) % gallery.length)
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-[4/5] w-full overflow-hidden border border-[#efe5ea] bg-blush-soft">
        {gallery[safeActive] ? (
          <Image
            src={gallery[safeActive]}
            alt={name}
            fill
            priority
            unoptimized={isUnoptimizedImageSrc(gallery[safeActive])}
            fetchPriority="high"
            sizes="(max-width: 1024px) 100vw, 55vw"
            className="object-cover transition-opacity duration-200"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-plum/55">
            <Gift className="h-10 w-10" strokeWidth={1.3} />
            <span className="text-xs font-medium uppercase tracking-wider">Photo Coming Soon</span>
          </div>
        )}

        {/* Top-left magnifying zoom button */}
        {gallery[safeActive] && (
          <button
            type="button"
            onClick={() => setZoomed(true)}
            aria-label="Zoom product image"
            className="absolute left-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-foreground shadow-sm transition-transform hover:scale-105"
          >
            <Search className="h-4 w-4" strokeWidth={1.6} />
          </button>
        )}

        {gallery.length > 1 && (
          <>
            <button
              type="button"
              onClick={prev}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm hover:bg-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={next}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm hover:bg-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>

      {/* Mobile index indicator (< 1/N >) */}
      {gallery.length > 1 && (
        <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground lg:hidden">
          <button type="button" onClick={prev} aria-label="Previous image" className="p-1">
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="tabular-nums">
            {active + 1}/{gallery.length}
          </span>
          <button type="button" onClick={next} aria-label="Next image" className="p-1">
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Desktop thumbnails */}
      {gallery.length > 1 && (
        <div className="no-scrollbar hidden gap-2.5 overflow-x-auto lg:flex">
          {gallery.map((img, i) => (
            <button
              key={img + i}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`View image ${i + 1}`}
              className={cn(
                'relative h-20 w-20 shrink-0 overflow-hidden border bg-blush-soft transition-colors',
                i === active ? 'border-foreground ring-1 ring-foreground' : 'border-border hover:border-foreground/50',
              )}
            >
              <Image
                src={img}
                alt={`${name} thumbnail ${i + 1}`}
                fill
                loading="lazy"
                unoptimized={isUnoptimizedImageSrc(img)}
                sizes="80px"
                className="object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {/* Lightbox zoom modal */}
      {zoomed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${name} zoomed view`}
          onClick={() => setZoomed(false)}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4"
        >
          <button
            type="button"
            onClick={() => setZoomed(false)}
            aria-label="Close zoom"
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative aspect-[4/5] max-h-[85vh] w-full max-w-xl bg-white"
          >
            <Image
              src={gallery[safeActive]}
              alt={name}
              fill
              unoptimized={isUnoptimizedImageSrc(gallery[safeActive])}
              sizes="(max-width: 768px) 95vw, 600px"
              className="object-contain"
            />
          </div>
        </div>
      )}
    </div>
  )
}
