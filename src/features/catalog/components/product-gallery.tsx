'use client'

import { useState } from 'react'
import Image from 'next/image'
import { cn } from '@/lib/utils'

export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const [active, setActive] = useState(0)
  const gallery = images.length > 0 ? images : ['/products/red-rose-bouquet.png']

  return (
    <div className="flex flex-col gap-4">
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-border bg-muted shadow-soft">
        <Image
          src={gallery[active]}
          alt={name}
          fill
          priority
          fetchPriority="high"
          sizes="(max-width: 1024px) 100vw, 50vw"
          className="object-cover transition-opacity duration-200"
        />
      </div>

      {gallery.length > 1 && (
        <div className="no-scrollbar flex gap-3 overflow-x-auto">
          {gallery.map((img, i) => (
            <button
              key={img + i}
              onClick={() => setActive(i)}
              aria-label={`View image ${i + 1}`}
              className={cn(
                'relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border-2 bg-muted transition-colors',
                i === active ? 'border-brand' : 'border-border hover:border-brand/50',
              )}
            >
              <Image
                src={img}
                alt={`${name} thumbnail ${i + 1}`}
                fill
                loading="lazy"
                sizes="80px"
                className="object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
