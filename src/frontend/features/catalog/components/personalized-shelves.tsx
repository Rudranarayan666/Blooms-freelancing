'use client'

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import type { Category, Product } from '@/shared/types/catalog'
import { apiFetch } from '@/frontend/lib/api-client'
import { ProductCard } from './product-card'
import {
  readRecentProductsSnapshot,
  subscribeRecentProducts,
} from './recently-viewed'

const EMPTY_LIST: Product[] = []

type BrowsingEntry = { slug: string; category?: string; viewedAt?: string }

/**
 * Privacy-conscious personalisation shelf rendered ONLY when real guest or
 * logged-in browsing history exists. Never replaces the curated homepage.
 */
export function PersonalizedHomepageShelves({
  products,
  categories,
}: {
  products: Product[]
  categories: Category[]
}) {
  const localRecent = useSyncExternalStore(
    subscribeRecentProducts,
    readRecentProductsSnapshot,
    () => EMPTY_LIST,
  )
  const [serverHistory, setServerHistory] = useState<BrowsingEntry[]>([])

  useEffect(() => {
    let cancelled = false
    apiFetch('/api/customer/personalisation')
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { browsingHistory?: BrowsingEntry[] } | null) => {
        if (!cancelled && Array.isArray(body?.browsingHistory)) {
          setServerHistory(body.browsingHistory)
        }
      })
      .catch(() => null)
    return () => {
      cancelled = true
    }
  }, [])

  const bySlug = useMemo(() => new Map(products.map((p) => [p.slug, p])), [products])

  const recentlyViewedLive = useMemo(() => {
    const mergedSlugs: string[] = []
    for (const p of localRecent) {
      if (p.slug && !mergedSlugs.includes(p.slug)) mergedSlugs.push(p.slug)
    }
    for (const entry of serverHistory) {
      if (entry.slug && !mergedSlugs.includes(entry.slug)) mergedSlugs.push(entry.slug)
    }
    return mergedSlugs
      .map((slug) => bySlug.get(slug))
      .filter((p): p is Product => Boolean(p))
      .slice(0, 4)
  }, [localRecent, serverHistory, bySlug])

  const topCategory = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of recentlyViewedLive) {
      for (const c of p.categories) {
        counts.set(c, (counts.get(c) ?? 0) + 1)
      }
    }
    for (const entry of serverHistory) {
      if (entry.category) {
        counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1)
      }
    }
    let bestSlug = ''
    let bestScore = 0
    for (const [slug, score] of counts.entries()) {
      if (score > bestScore) {
        bestSlug = slug
        bestScore = score
      }
    }
    return categories.find((c) => c.slug === bestSlug) ?? null
  }, [recentlyViewedLive, serverHistory, categories])

  const moreFromCategory = useMemo(() => {
    if (!topCategory) return []
    const viewedSet = new Set(recentlyViewedLive.map((p) => p.slug))
    return products
      .filter(
        (p) =>
          p.inStock !== false &&
          p.categories.includes(topCategory.slug) &&
          !viewedSet.has(p.slug),
      )
      .slice(0, 4)
  }, [products, topCategory, recentlyViewedLive])

  const youMayAlsoLike = useMemo(() => {
    if (recentlyViewedLive.length === 0) return []
    const excluded = new Set([
      ...recentlyViewedLive.map((p) => p.slug),
      ...moreFromCategory.map((p) => p.slug),
    ])
    const browsedCatSlugs = new Set(recentlyViewedLive.flatMap((p) => p.categories))
    return products
      .filter((p) => p.inStock !== false && !excluded.has(p.slug))
      .sort((a, b) => {
        const aCatOverlap = a.categories.filter((c) => browsedCatSlugs.has(c)).length
        const bCatOverlap = b.categories.filter((c) => browsedCatSlugs.has(c)).length
        if (bCatOverlap !== aCatOverlap) return bCatOverlap - aCatOverlap
        return Number(Boolean(b.bestSeller || b.isFastSelling)) - Number(Boolean(a.bestSeller || a.isFastSelling))
      })
      .slice(0, 4)
  }, [products, recentlyViewedLive, moreFromCategory])

  if (recentlyViewedLive.length === 0) return null

  return (
    <section className="border-t border-border/70 bg-white py-10 md:py-14">
      <div className="mx-auto max-w-[1280px] space-y-10 px-3 sm:px-6 lg:px-10">
        <div>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[20px] font-normal tracking-tight text-foreground sm:text-2xl">
              Continue exploring
            </h2>
            <Link
              href="/shop"
              className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-plum hover:underline"
            >
              Browse all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-4">
            {recentlyViewedLive.map((p, idx) => (
              <ProductCard key={p.slug} product={p} index={idx} />
            ))}
          </div>
        </div>

        {topCategory && moreFromCategory.length > 0 && (
          <div>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[20px] font-normal tracking-tight text-foreground sm:text-2xl">
                More from {topCategory.name}
              </h2>
              <Link
                href={`/shop/${topCategory.slug}`}
                className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-plum hover:underline"
              >
                View {topCategory.name} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-4">
              {moreFromCategory.map((p, idx) => (
                <ProductCard key={p.slug} product={p} index={idx} />
              ))}
            </div>
          </div>
        )}

        {youMayAlsoLike.length > 0 && (
          <div>
            <h2 className="text-[20px] font-normal tracking-tight text-foreground sm:text-2xl">
              You may also like
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-4">
              {youMayAlsoLike.map((p, idx) => (
                <ProductCard key={p.slug} product={p} index={idx} />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
