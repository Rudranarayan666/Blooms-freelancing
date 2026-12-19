'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { PageHero } from '@/frontend/components/shared/page-hero'
import { ShopCatalog } from '@/frontend/features/catalog/components/shop-catalog'
import { RecentlyViewedSection } from '@/frontend/features/catalog/components/recently-viewed'
import { fetchLiveCatalogSnapshot } from '@/frontend/lib/live-catalog-client'
import { VIRTUAL_COLLECTIONS } from '@/shared/config/collections'
import type { Category, Product } from '@/shared/types/catalog'

const SLUG_RE = /^[a-z0-9-]{1,120}$/

export function LiveCategoryView({
  initialSlug,
  initialProducts,
  initialCategories,
  studioPhone,
}: {
  initialSlug: string
  initialProducts: Product[]
  initialCategories: Category[]
  studioPhone: string
}) {
  const [slug, setSlug] = useState(initialSlug)
  const [products, setProducts] = useState(initialProducts)
  const [categories, setCategories] = useState(initialCategories)
  const [phone, setPhone] = useState(studioPhone)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const pathMatch = window.location.pathname.match(/^\/shop\/([^/?#]+)/)
    const runtimeSlug = pathMatch ? decodeURIComponent(pathMatch[1]) : initialSlug
    if (!runtimeSlug || runtimeSlug === 'collection-sync' || !SLUG_RE.test(runtimeSlug)) {
      queueMicrotask(() => {
        if (!active) return
        setLoading(false)
      })
      return () => {
        active = false
      }
    }

    fetchLiveCatalogSnapshot()
      .then((snapshot) => {
        if (!active) return
        setSlug(runtimeSlug)
        if (snapshot) {
          setProducts(snapshot.products)
          setCategories(snapshot.categories)
          if (snapshot.siteContent?.contactPhone) setPhone(snapshot.siteContent.contactPhone)
          const matchedCat = snapshot.categories.find((c) => c.slug === runtimeSlug)
          const virtual = VIRTUAL_COLLECTIONS[runtimeSlug]
          if (matchedCat || virtual) {
            document.title =
              matchedCat?.seoTitle || `${matchedCat?.name ?? virtual!.name} — Bloom Blossom`
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [initialSlug])

  const cat = categories.find((c) => c.slug === slug) ?? null
  const virtual = !cat ? VIRTUAL_COLLECTIONS[slug] : undefined

  if (loading && !cat && !virtual) {
    return (
      <div className="mx-auto max-w-[1280px] px-3 py-10 sm:px-6 lg:px-10" aria-busy="true">
        <div className="h-7 w-56 animate-pulse rounded bg-blush-soft" />
        <div className="mt-3 h-4 w-96 max-w-full animate-pulse rounded bg-blush-soft" />
        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-[4/5] animate-pulse border border-border bg-blush-soft" />
          ))}
        </div>
      </div>
    )
  }

  if (!cat && !virtual) {
    return (
      <div className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
        <span className="text-xs font-bold uppercase tracking-[0.14em] text-plum">
          404 · Collection not found
        </span>
        <h1 className="mt-3 text-3xl font-normal tracking-tight text-foreground sm:text-4xl">
          We couldn&apos;t find that collection
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
          Browse all handcrafted bouquets and hampers or try our Gift Finder.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/shop"
            className="inline-flex h-11 items-center justify-center rounded-full bg-foreground px-7 text-sm font-medium text-white transition-colors hover:bg-black/85"
          >
            Browse All Products
          </Link>
          <Link
            href="/gift-finder"
            className="inline-flex h-11 items-center justify-center rounded-full border border-foreground bg-white px-7 text-sm font-medium text-foreground transition-colors hover:bg-blush-soft"
          >
            Try Gift Finder
          </Link>
        </div>
      </div>
    )
  }

  const displayName = cat?.name ?? virtual!.name
  const displayBlurb = cat?.blurb ?? virtual!.blurb
  const resolvedProducts =
    !cat && slug === 'best-seller'
      ? (() => {
          const tagged = products.filter((p) => p.bestSeller || p.categories.includes('best-seller'))
          return tagged.length > 0 ? tagged : products.filter((p) => p.inStock !== false)
        })()
      : products
  const resolvedInitialCategory = !cat && slug === 'best-seller' ? null : (cat?.slug ?? slug)

  return (
    <>
      <PageHero
        eyebrow="COLLECTION"
        title={displayName}
        description={displayBlurb}
        crumbs={[
          { label: 'Home', href: '/' },
          { label: 'All Products', href: '/shop' },
          { label: displayName },
        ]}
      />
      <Suspense fallback={null}>
        <ShopCatalog
          key={cat?.slug ?? slug}
          products={resolvedProducts}
          categories={categories}
          studioPhone={phone}
          initialCategory={resolvedInitialCategory}
        />
      </Suspense>
      <RecentlyViewedSection />
    </>
  )
}
