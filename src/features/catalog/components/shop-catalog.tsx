'use client'

import { useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Search } from 'lucide-react'
import { CategoryChips } from '@/features/catalog/components/category-chips'
import { ProductGrid } from '@/features/catalog/components/product-grid'
import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { products as seedProducts, type Product } from '@/lib/products'
import { categories as seedCategories, type Category } from '@/lib/categories'
import { whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/lib/site'

export function ShopCatalog({
  products = seedProducts,
  categories = seedCategories,
}: {
  products?: Product[]
  categories?: Category[]
}) {
  const searchParams = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [activeCategory, setActiveCategory] = useState<string | null>(null)
  const [sort, setSort] = useState<string>(searchParams.get('sort') ?? 'newest')

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = products.filter((p) => {
      const matchesCategory = !activeCategory || p.categories.includes(activeCategory)
      if (!matchesCategory) return false
      if (!q) return true
      const inName = p.name.toLowerCase().includes(q)
      const inCats = p.categories.some((slug) => {
        const cat = categories.find((c) => c.slug === slug)
        return cat?.name.toLowerCase().includes(q)
      })
      return inName || inCats
    })
    
    return filtered.sort((a, b) => {
      if (sort === 'price-asc') return a.price - b.price
      if (sort === 'price-desc') return b.price - a.price
      // default/newest
      return 0
    })
  }, [query, activeCategory, sort, products, categories])

  return (
    <div>
      {/* Sticky sub-header: search + chips */}
      <div className="sticky top-16 z-30 border-b border-border bg-background/95 py-4 backdrop-blur-md md:top-20">
        <div className="mx-auto max-w-7xl px-4 md:px-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 items-center gap-3 rounded-full border border-border bg-card px-4 py-2.5 shadow-soft">
              <Search className="h-5 w-5 shrink-0 text-muted-foreground" strokeWidth={1.5} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search bouquets, hampers, gifts..."
                className="w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <label htmlFor="sort" className="text-sm text-muted-foreground">Sort by:</label>
              <select
                id="sort"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="rounded-full border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-brand"
              >
                <option value="newest">Newest</option>
                <option value="price-asc">Price: Low to High</option>
                <option value="price-desc">Price: High to Low</option>
              </select>
            </div>
          </div>
        </div>
        <div className="mt-4">
          <CategoryChips
            active={activeCategory ?? undefined}
            onSelect={setActiveCategory}
            categories={categories}
          />
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-10 md:px-8 md:py-14">
        {filteredAndSorted.length > 0 ? (
          <ProductGrid products={filteredAndSorted} />
        ) : (
          <div className="mx-auto flex max-w-md flex-col items-center gap-5 py-16 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-blush">
              <Search className="h-9 w-9 text-brand" strokeWidth={1.5} />
            </div>
            <p className="text-lg leading-relaxed text-foreground/80 text-pretty">
              No results found. Try a different search, or message us on WhatsApp and
              we&apos;ll help you find the perfect gift.
            </p>
            <a
              href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-full bg-whatsapp px-6 py-3 text-sm font-medium text-white"
            >
              <WhatsAppIcon className="h-4 w-4" />
              Message us on WhatsApp
            </a>
          </div>
        )}
      </div>
    </div>
  )
}
