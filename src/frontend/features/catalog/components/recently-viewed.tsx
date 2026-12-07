'use client'

import { useEffect, useSyncExternalStore } from 'react'
import type { Product } from '@/shared/types/catalog'
import { ProductCard } from './product-card'

const STORAGE_KEY = 'bloom-blossom-recent'
const EVENT_NAME = 'bb-recent-change'
const EMPTY_LIST: Product[] = []

let cachedRaw: string | null = null
let cachedItems: Product[] = EMPTY_LIST

function readRecent(): Product[] {
  if (typeof window === 'undefined') return EMPTY_LIST
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === cachedRaw) return cachedItems
    cachedRaw = raw
    if (!raw) {
      cachedItems = EMPTY_LIST
      return cachedItems
    }
    const parsed = JSON.parse(raw)
    cachedItems = Array.isArray(parsed) ? parsed : EMPTY_LIST
    return cachedItems
  } catch {
    return EMPTY_LIST
  }
}

function subscribeRecent(cb: () => void) {
  window.addEventListener('storage', cb)
  window.addEventListener(EVENT_NAME, cb)
  return () => {
    window.removeEventListener('storage', cb)
    window.removeEventListener(EVENT_NAME, cb)
  }
}

export function RecordRecentlyViewed({ product }: { product: Product }) {
  useEffect(() => {
    const prev = readRecent().filter((p) => p.slug !== product.slug)
    const minimal: Product = {
      slug: product.slug,
      name: product.name,
      price: product.price,
      originalPrice: product.originalPrice,
      images: product.images.slice(0, 2),
      categories: product.categories,
      description: product.description,
      availability: product.availability,
      bestSeller: product.bestSeller,
      inStock: product.inStock,
    }
    const next = [minimal, ...prev].slice(0, 6)
    try {
      const raw = JSON.stringify(next)
      cachedRaw = raw
      cachedItems = next
      localStorage.setItem(STORAGE_KEY, raw)
      window.dispatchEvent(new Event(EVENT_NAME))
    } catch {
      // ignore storage quota errors
    }
  }, [product])

  return null
}

export function RecentlyViewedSection({ excludeSlug }: { excludeSlug?: string }) {
  const items = useSyncExternalStore(subscribeRecent, readRecent, () => EMPTY_LIST)
  const visible = excludeSlug ? items.filter((p) => p.slug !== excludeSlug) : items

  if (visible.length === 0) return null

  return (
    <section className="border-t border-border bg-white py-10 md:py-14">
      <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
        <h2 className="text-[20px] font-normal tracking-tight text-foreground sm:text-2xl">
          Recently viewed
        </h2>
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-4">
          {visible.slice(0, 4).map((product, i) => (
            <ProductCard key={product.slug} product={product} index={i} />
          ))}
        </div>
      </div>
    </section>
  )
}
