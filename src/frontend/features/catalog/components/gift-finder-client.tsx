'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Flame, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react'
import type { Category, Product } from '@/shared/types/catalog'
import {
  BUDGETS,
  OCCASIONS,
  RECIPIENTS,
  filterAndSortGiftMatches,
  type BudgetId,
  type DiscoverySortId,
  type OccasionId,
  type ProductAgeFilter,
  type RecipientId,
} from '../discovery-config'
import { ProductCard } from './product-card'
import { useLiveCatalogData } from '@/frontend/lib/live-catalog-client'
import { cn } from '@/frontend/lib/utils'

export function GiftFinderClient({
  products: initialProducts,
  categories: initialCategories = [],
}: {
  products: Product[]
  categories?: Category[]
}) {
  const { products, categories } = useLiveCatalogData({
    products: initialProducts,
    categories: initialCategories,
  })
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [occasion, setOccasion] = useState<OccasionId>('birthday')
  const [recipient, setRecipient] = useState<RecipientId>('her')
  const [budget, setBudget] = useState<BudgetId>('any')
  const [selectedCategory, setSelectedCategory] = useState<string>('')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [ageFilter, setAgeFilter] = useState<ProductAgeFilter>('all')
  const [trendingOnly, setTrendingOnly] = useState(false)
  const [onSaleOnly, setOnSaleOnly] = useState(false)
  const [inStockOnly, setInStockOnly] = useState(true)
  const [shippingType, setShippingType] = useState<'all' | 'local-fresh' | 'pan-india'>('all')
  const [sort, setSort] = useState<DiscoverySortId>('best-match')

  const parsedMin = minPrice.trim() ? Number(minPrice) : null
  const parsedMax = maxPrice.trim() ? Number(maxPrice) : null

  const { matches, reasonsBySlug, nearMatches } = useMemo(
    () =>
      filterAndSortGiftMatches(products, {
        occasion,
        recipient,
        budget,
        minPrice: Number.isFinite(parsedMin) ? parsedMin : null,
        maxPrice: Number.isFinite(parsedMax) ? parsedMax : null,
        category: selectedCategory || null,
        age: ageFilter,
        trendingOnly,
        onSaleOnly,
        inStockOnly,
        shippingType,
        sort,
      }),
    [
      products,
      occasion,
      recipient,
      budget,
      parsedMin,
      parsedMax,
      selectedCategory,
      ageFilter,
      trendingOnly,
      onSaleOnly,
      inStockOnly,
      shippingType,
      sort,
    ],
  )

  const activeOccasion = OCCASIONS.find((o) => o.id === occasion)
  const activeRecipient = RECIPIENTS.find((r) => r.id === recipient)

  function resetAll() {
    setStep(1)
    setOccasion('birthday')
    setRecipient('her')
    setBudget('any')
    setSelectedCategory('')
    setMinPrice('')
    setMaxPrice('')
    setAgeFilter('all')
    setTrendingOnly(false)
    setOnSaleOnly(false)
    setInStockOnly(true)
    setShippingType('all')
    setSort('best-match')
  }

  return (
    <div className="space-y-8">
      {/* Compact 3-Step Interactive Picker */}
      <div className="border border-border bg-white p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-plum">
            <Sparkles className="h-4 w-4" />
            Step {step} of 3 · {activeOccasion?.label} · {activeRecipient?.label}
          </div>
          <div className="flex gap-2">
            {[1, 2, 3].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStep(s as 1 | 2 | 3)}
                className={cn(
                  'h-8 rounded-full border px-3 text-xs font-medium transition-colors',
                  step === s
                    ? 'border-foreground bg-foreground text-white'
                    : 'border-border bg-white text-muted-foreground hover:border-foreground hover:text-foreground',
                )}
              >
                {s === 1 ? 'Occasion' : s === 2 ? 'Recipient' : 'Budget'}
              </button>
            ))}
          </div>
        </div>

        {step === 1 && (
          <div className="pt-5">
            <h2 className="text-lg font-bold text-foreground sm:text-xl">
              What is the occasion?
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {OCCASIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOccasion(item.id)
                    setStep(2)
                  }}
                  className={cn(
                    'flex flex-col items-start border p-4 text-left transition-colors',
                    occasion === item.id
                      ? 'border-foreground bg-blush-soft'
                      : 'border-border bg-white hover:border-foreground/50',
                  )}
                >
                  <span className="text-sm font-bold text-foreground">{item.label}</span>
                  <span className="mt-1 text-xs text-muted-foreground">{item.subtitle}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="pt-5">
            <h2 className="text-lg font-bold text-foreground sm:text-xl">
              Who is the gift for?
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {RECIPIENTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setRecipient(item.id)
                    setStep(3)
                  }}
                  className={cn(
                    'flex min-h-[56px] items-center justify-center border p-4 text-center text-sm font-bold transition-colors',
                    recipient === item.id
                      ? 'border-foreground bg-blush-soft text-plum'
                      : 'border-border bg-white text-foreground hover:border-foreground/50',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="pt-5">
            <h2 className="text-lg font-bold text-foreground sm:text-xl">
              What is your comfortable budget?
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {BUDGETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setBudget(item.id)
                    if (item.id !== 'any') {
                      setMinPrice('')
                      setMaxPrice('')
                    }
                  }}
                  className={cn(
                    'flex min-h-[56px] items-center justify-center border p-4 text-center text-sm font-bold transition-colors',
                    budget === item.id
                      ? 'border-foreground bg-foreground text-white'
                      : 'border-border bg-white text-foreground hover:border-foreground/50',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Precision Filter Toolbar */}
        <div className="mt-6 space-y-3 border-t border-border/70 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-foreground">
              <SlidersHorizontal className="h-3.5 w-3.5 text-plum" />
              Refine Price, Collection &amp; Product Age
            </span>
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset all
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                value={minPrice}
                onChange={(e) => {
                  setMinPrice(e.target.value)
                  if (e.target.value.trim()) setBudget('any')
                }}
                aria-label="Minimum price"
                placeholder="Min ₹"
                className="h-9 w-full rounded-md border border-border bg-white px-2.5 text-xs outline-none focus:border-foreground"
              />
              <span className="text-xs text-muted-foreground">–</span>
              <input
                type="number"
                min={0}
                value={maxPrice}
                onChange={(e) => {
                  setMaxPrice(e.target.value)
                  if (e.target.value.trim()) setBudget('any')
                }}
                aria-label="Maximum price"
                placeholder="Max ₹"
                className="h-9 w-full rounded-md border border-border bg-white px-2.5 text-xs outline-none focus:border-foreground"
              />
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label="Filter by collection"
              className="h-9 rounded-md border border-border bg-white px-2.5 text-xs text-foreground outline-none focus:border-foreground"
            >
              <option value="">All Collections</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={ageFilter}
              onChange={(e) => setAgeFilter(e.target.value as ProductAgeFilter)}
              aria-label="Filter by product age"
              className="h-9 rounded-md border border-border bg-white px-2.5 text-xs text-foreground outline-none focus:border-foreground"
            >
              <option value="all">All Ages</option>
              <option value="new">New Arrivals</option>
              <option value="older">Classic Favourites</option>
            </select>

            <select
              value={shippingType}
              onChange={(e) =>
                setShippingType(e.target.value as 'all' | 'local-fresh' | 'pan-india')
              }
              aria-label="Filter by delivery zone"
              className="h-9 rounded-md border border-border bg-white px-2.5 text-xs text-foreground outline-none focus:border-foreground"
            >
              <option value="all">All Delivery Zones</option>
              <option value="pan-india">Pan-India Delivery</option>
              <option value="local-fresh">Mumbai &amp; Thane Fresh Only</option>
            </select>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as DiscoverySortId)}
              aria-label="Sort matched products"
              className="h-9 rounded-md border border-border bg-white px-2.5 text-xs font-medium text-foreground outline-none focus:border-foreground"
            >
              <option value="best-match">Sort: Best Match</option>
              <option value="trending">Sort: Trending &amp; Fast Selling</option>
              <option value="newest">Sort: Newest Products First</option>
              <option value="oldest">Sort: Older Products First</option>
              <option value="price-asc">Sort: Price Low to High</option>
              <option value="price-desc">Sort: Price High to Low</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <button
              type="button"
              onClick={() => setTrendingOnly((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-3 py-1 font-medium transition-colors',
                trendingOnly
                  ? 'border-sale bg-sale text-white'
                  : 'border-border bg-white text-muted-foreground hover:border-foreground hover:text-foreground',
              )}
            >
              <Flame className="h-3.5 w-3.5" />
              Trending / Fast Selling
            </button>
            <button
              type="button"
              onClick={() => setOnSaleOnly((v) => !v)}
              className={cn(
                'rounded-full border px-3 py-1 font-medium transition-colors',
                onSaleOnly
                  ? 'border-plum bg-blush-soft text-plum'
                  : 'border-border bg-white text-muted-foreground hover:border-foreground hover:text-foreground',
              )}
            >
              On Sale
            </button>
            <button
              type="button"
              onClick={() => setInStockOnly((v) => !v)}
              className={cn(
                'rounded-full border px-3 py-1 font-medium transition-colors',
                inStockOnly
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                  : 'border-border bg-white text-muted-foreground hover:border-foreground hover:text-foreground',
              )}
            >
              In Stock Only
            </button>
          </div>
        </div>
      </div>

      {/* Live Matching Results */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-normal tracking-tight text-foreground sm:text-2xl">
            Recommended gifts ({matches.length})
          </h2>
          <Link
            href="/build-hamper"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-plum underline underline-offset-4 hover:text-sale"
          >
            Or build a custom gift combo <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {matches.length > 0 ? (
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-4">
            {matches.map((product, i) => (
              <div key={product.slug} className="flex flex-col">
                <ProductCard product={product} index={i} />
                {reasonsBySlug[product.slug]?.[0] && (
                  <p className="mt-1 truncate px-1 text-[11px] font-medium text-plum">
                    {reasonsBySlug[product.slug].slice(0, 2).join(' · ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-5 space-y-6">
            <div className="border border-border bg-white p-8 text-center">
              <p className="text-sm text-foreground/85">
                {ageFilter === 'older'
                  ? 'No classic gifts match your current filters — switch to "All Ages" or widen your price range.'
                  : 'No in-stock combinations match every active filter right now.'}
              </p>
              <button
                type="button"
                onClick={resetAll}
                className="mt-4 rounded-full bg-foreground px-6 py-2 text-xs font-medium text-white"
              >
                Reset Gift Finder Filters
              </button>
            </div>
            {nearMatches.length > 0 && (
              <div>
                <h3 className="mb-3 text-base font-medium text-foreground">
                  Closest matches you might like
                </h3>
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-4">
                  {nearMatches.map((p, i) => (
                    <ProductCard key={p.slug} product={p} index={i} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
