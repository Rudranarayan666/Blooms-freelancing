'use client'

import { useMemo, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Flame, Search, Sparkles } from 'lucide-react'
import { CategoryChips } from '@/frontend/features/catalog/components/category-chips'
import { ProductGrid } from '@/frontend/features/catalog/components/product-grid'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import {
  BUDGETS,
  OCCASIONS,
  compareProductsBySort,
  isProductTrending,
  matchesBudget,
  matchesProductAge,
  type BudgetId,
  type DiscoverySortId,
  type OccasionId,
  type ProductAgeFilter,
} from '@/frontend/features/catalog/discovery-config'
import type { Product, Category } from '@/shared/types/catalog'
import { whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/shared/config/site'
import { useLiveCatalogData } from '@/frontend/lib/live-catalog-client'
import { cn } from '@/frontend/lib/utils'

export function ShopCatalog({
  products: initialProducts = [],
  categories: initialCategories = [],
  studioPhone,
  initialCategory = null,
  onlyBestSellers = false,
}: {
  products?: Product[]
  categories?: Category[]
  studioPhone?: string
  initialCategory?: string | null
  onlyBestSellers?: boolean
}) {
  const { products, categories } = useLiveCatalogData({
    products: initialProducts,
    categories: initialCategories,
  })
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const paramsKey = searchParams.toString()
  const [prevParamsKey, setPrevParamsKey] = useState(paramsKey)
  const [prevInitialCategory, setPrevInitialCategory] = useState(initialCategory)
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [activeCategory, setActiveCategory] = useState<string | null>(initialCategory)
  const [inStockOnly, setInStockOnly] = useState(false)
  const [trendingOnly, setTrendingOnly] = useState(false)
  const [onSaleOnly, setOnSaleOnly] = useState(false)
  const [ageFilter, setAgeFilter] = useState<ProductAgeFilter>('all')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [activeOccasion, setActiveOccasion] = useState<OccasionId | null>(
    (searchParams.get('occasion') as OccasionId) || null,
  )
  const [activeBudget, setActiveBudget] = useState<BudgetId>(
    (searchParams.get('budget') as BudgetId) || 'any',
  )
  const [sort, setSort] = useState<DiscoverySortId>(
    (searchParams.get('sort') as DiscoverySortId) || 'featured',
  )

  if (initialCategory !== prevInitialCategory) {
    setPrevInitialCategory(initialCategory)
    setActiveCategory(initialCategory)
  }

  if (paramsKey !== prevParamsKey) {
    setPrevParamsKey(paramsKey)
    setQuery(searchParams.get('q') ?? '')
    setActiveOccasion((searchParams.get('occasion') as OccasionId) || null)
    setActiveBudget((searchParams.get('budget') as BudgetId) || 'any')
    setSort((searchParams.get('sort') as DiscoverySortId) || 'featured')
  }

  const parsedMin = minPrice.trim() ? Number(minPrice) : null
  const parsedMax = maxPrice.trim() ? Number(maxPrice) : null

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase()
    const occConfig = OCCASIONS.find((o) => o.id === activeOccasion)

    const filtered = products.filter((p) => {
      if (onlyBestSellers && !activeCategory) {
        const hasTaggedBest = products.some(
          (item) => item.bestSeller || item.categories.includes('best-seller'),
        )
        if (hasTaggedBest) {
          if (!p.bestSeller && !p.categories.includes('best-seller')) return false
        } else if (p.inStock === false) {
          return false
        }
      }
      if (inStockOnly && p.inStock === false) return false
      if (trendingOnly && !isProductTrending(p)) return false
      if (onSaleOnly && !(p.originalPrice && p.originalPrice > p.price)) return false
      if (!matchesProductAge(p, ageFilter)) return false
      if (activeCategory && !p.categories.includes(activeCategory)) return false
      if (occConfig && !p.categories.some((c) => occConfig.categorySlugs.includes(c))) {
        return false
      }
      if (!matchesBudget(p.price, activeBudget)) return false
      if (Number.isFinite(parsedMin) && parsedMin !== null && p.price < parsedMin) return false
      if (Number.isFinite(parsedMax) && parsedMax !== null && p.price > parsedMax) return false
      if (!q) return true
      const inName = p.name.toLowerCase().includes(q)
      const inCats = p.categories.some((slug) => {
        const cat = categories.find((c) => c.slug === slug)
        return cat?.name.toLowerCase().includes(q)
      })
      const inTags = p.tags?.some((t) => t.toLowerCase().includes(q))
      return inName || inCats || Boolean(inTags)
    })

    return [...filtered].sort((a, b) => compareProductsBySort(a, b, sort))
  }, [
    onlyBestSellers,
    query,
    activeCategory,
    inStockOnly,
    trendingOnly,
    onSaleOnly,
    ageFilter,
    parsedMin,
    parsedMax,
    activeOccasion,
    activeBudget,
    sort,
    products,
    categories,
  ])

  const fallbackPopular = useMemo(
    () => products.filter((p) => p.bestSeller && p.inStock !== false).slice(0, 4),
    [products],
  )

  function clearFilters() {
    setQuery('')
    setActiveCategory(null)
    setInStockOnly(false)
    setTrendingOnly(false)
    setOnSaleOnly(false)
    setAgeFilter('all')
    setMinPrice('')
    setMaxPrice('')
    setActiveOccasion(null)
    setActiveBudget('any')
    setSort('featured')
    if (searchParams.toString()) {
      router.replace(pathname, { scroll: false })
    }
  }

  return (
    <div className="bg-blush/50">
      {/* Filter & category toolbar */}
      <div className="border-b border-border bg-white py-3.5">
        <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 items-center gap-2.5 rounded-full border border-border bg-white px-4 py-2 focus-within:border-foreground">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.6} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search bouquets, chocolates, hampers..."
                className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
              />
            </div>
            <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
              <span className="text-xs text-muted-foreground tabular-nums">
                {filteredAndSorted.length} products
              </span>
              <div className="flex items-center gap-2">
                <label htmlFor="sort" className="text-xs text-muted-foreground">
                  Sort:
                </label>
                <select
                  id="sort"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as DiscoverySortId)}
                  className="rounded-full border border-border bg-white px-3 py-1.5 text-xs font-medium text-foreground outline-none focus:border-foreground"
                >
                  <option value="featured">Featured</option>
                  <option value="trending">Trending / Fast Selling</option>
                  <option value="newest">Newest Products First</option>
                  <option value="oldest">Older Products First</option>
                  <option value="price-asc">Price: Low to High</option>
                  <option value="price-desc">Price: High to Low</option>
                </select>
              </div>
            </div>
          </div>

          {/* Occasion, Price Range, Age & Trending filter pills */}
          <div className="no-scrollbar mt-3 flex flex-wrap items-center gap-1.5">
            {OCCASIONS.map((occ) => {
              const selected = activeOccasion === occ.id
              return (
                <button
                  key={occ.id}
                  type="button"
                  onClick={() => setActiveOccasion(selected ? null : occ.id)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    selected
                      ? 'border-plum bg-blush-soft text-plum'
                      : 'border-border bg-white text-muted-foreground hover:border-foreground/50 hover:text-foreground',
                  )}
                >
                  {occ.label}
                </button>
              )
            })}
            <span className="mx-1 hidden h-4 w-[1px] bg-border sm:inline-block" aria-hidden />
            {BUDGETS.filter((b) => b.id !== 'any').map((b) => {
              const selected = activeBudget === b.id
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setActiveBudget(selected ? 'any' : b.id)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    selected
                      ? 'border-foreground bg-foreground text-white'
                      : 'border-border bg-white text-muted-foreground hover:border-foreground/50 hover:text-foreground',
                  )}
                >
                  {b.label}
                </button>
              )
            })}
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={0}
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                aria-label="Min price"
                placeholder="Min ₹"
                className="h-7 w-20 rounded-full border border-border bg-white px-2.5 text-xs outline-none focus:border-foreground"
              />
              <span className="text-xs text-muted-foreground">–</span>
              <input
                type="number"
                min={0}
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                aria-label="Max price"
                placeholder="Max ₹"
                className="h-7 w-20 rounded-full border border-border bg-white px-2.5 text-xs outline-none focus:border-foreground"
              />
            </div>
            <select
              value={ageFilter}
              onChange={(e) => setAgeFilter(e.target.value as ProductAgeFilter)}
              aria-label="Filter by product age"
              className="h-7 rounded-full border border-border bg-white px-2.5 text-xs text-foreground outline-none focus:border-foreground"
            >
              <option value="all">New &amp; Older</option>
              <option value="new">New Products</option>
              <option value="older">Older Products</option>
            </select>
            <button
              type="button"
              onClick={() => setTrendingOnly((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                trendingOnly
                  ? 'border-sale bg-sale text-white'
                  : 'border-border bg-white text-muted-foreground hover:border-foreground/50 hover:text-foreground',
              )}
            >
              <Flame className="h-3 w-3" />
              Trending
            </button>
            <button
              type="button"
              onClick={() => setOnSaleOnly((v) => !v)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                onSaleOnly
                  ? 'border-plum bg-blush-soft text-plum'
                  : 'border-border bg-white text-muted-foreground hover:border-foreground/50 hover:text-foreground',
              )}
            >
              On sale
            </button>
            <button
              type="button"
              onClick={() => setInStockOnly((v) => !v)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                inStockOnly
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                  : 'border-border bg-white text-muted-foreground hover:border-foreground/50 hover:text-foreground',
              )}
            >
              In stock only
            </button>
          </div>
        </div>

        <div className="mt-3">
          <CategoryChips
            active={activeCategory ?? undefined}
            onSelect={setActiveCategory}
            categories={categories}
          />
        </div>
      </div>

      <div className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10">
        {filteredAndSorted.length > 0 ? (
          <ProductGrid products={filteredAndSorted} />
        ) : (
          <div className="space-y-8">
            <div className="mx-auto flex max-w-lg flex-col items-center gap-4 border border-border bg-white p-8 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-blush-soft">
                <Search className="h-6 w-6 text-plum" strokeWidth={1.5} />
              </div>
              <p className="text-base leading-relaxed text-foreground/85 text-pretty">
                No gifts matched those exact filters. Reset filters, try our Gift Finder, or
                message our Thane studio directly.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-full bg-foreground px-5 py-2 text-xs font-medium text-white"
                >
                  Reset filters
                </button>
                <Link
                  href="/gift-finder"
                  className="inline-flex items-center gap-1.5 rounded-full border border-foreground px-5 py-2 text-xs font-medium text-foreground"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Try Gift Finder
                </Link>
                <a
                  href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE, studioPhone)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-whatsapp px-5 py-2 text-xs font-medium text-white"
                >
                  <WhatsAppIcon className="h-3.5 w-3.5" />
                  WhatsApp Studio
                </a>
              </div>
            </div>

            {fallbackPopular.length > 0 && (
              <div>
                <h2 className="mb-4 text-lg font-medium text-foreground">
                  Popular picks you might like instead
                </h2>
                <ProductGrid products={fallbackPopular} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
