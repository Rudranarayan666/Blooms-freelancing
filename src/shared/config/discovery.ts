import type { Product } from '@/shared/types/catalog'

export type OccasionId = 'birthday' | 'anniversary' | 'wedding' | 'celebration' | 'just-because'
export type RecipientId = 'her' | 'him' | 'couple' | 'anyone'
export type BudgetId = 'under-899' | '900-1499' | '1500-plus' | 'any'
export type ProductAgeFilter = 'all' | 'new' | 'older'
export type DiscoverySortId =
  | 'best-match'
  | 'featured'
  | 'trending'
  | 'newest'
  | 'oldest'
  | 'price-asc'
  | 'price-desc'

export const NEW_PRODUCT_WINDOW_DAYS = 30

export const OCCASIONS: {
  id: OccasionId
  label: string
  subtitle: string
  categorySlugs: string[]
  primaryCategories: string[]
  keywords: string[]
}[] = [
  {
    id: 'birthday',
    label: 'Birthday',
    subtitle: 'Party banners, chocolates, mini bouquets & gift hampers',
    categorySlugs: [
      'personalised-party-banners',
      'chocolate',
      'hamper',
      'mini-bouquet-keychain',
      'single-rose',
      'girls',
      'for-mans',
      'bangles-jhumka',
    ],
    primaryCategories: ['personalised-party-banners', 'chocolate', 'hamper'],
    keywords: ['birthday', 'banner', 'chocolate', 'kitkat', 'crispello', 'hamper', 'mini'],
  },
  {
    id: 'anniversary',
    label: 'Anniversary & Romance',
    subtitle: 'Single roses, chocolate hampers & jewellery boxes',
    categorySlugs: [
      'single-rose',
      'chocolate',
      'hamper',
      'bangles-jhumka',
      'mini-bouquet-keychain',
      'wedding-nikah',
      'girls',
      'for-mans',
    ],
    primaryCategories: ['single-rose', 'chocolate', 'bangles-jhumka'],
    keywords: ['rose', 'bouquet', 'silk', 'chocolate', 'love', 'luxury', 'jhumka'],
  },
  {
    id: 'wedding',
    label: 'Wedding & Nikah',
    subtitle: 'Bridal bouquets, floral gajras & bangles hampers',
    categorySlugs: ['wedding-nikah', 'bangles-jhumka', 'hamper', 'real', 'artificial'],
    primaryCategories: ['wedding-nikah', 'bangles-jhumka'],
    keywords: ['wedding', 'nikah', 'bridal', 'gajra', 'kashmiri', 'bangles', 'jhumka'],
  },
  {
    id: 'celebration',
    label: 'Congratulations & Festive',
    subtitle: 'Dry fruit hampers, chocolate suitcases & curated boxes',
    categorySlugs: ['hamper', 'for-mans', 'girls', 'chocolate', 'bangles-jhumka'],
    primaryCategories: ['hamper', 'chocolate'],
    keywords: ['hamper', 'dry fruit', 'suitcase', 'combo', 'eidi', 'premium', 'luxury'],
  },
  {
    id: 'just-because',
    label: 'Just Because',
    subtitle: 'Single stems, cute keychains & sweet candy bouquets',
    categorySlugs: ['single-rose', 'mini-bouquet-keychain', 'chocolate', 'artificial', 'girls'],
    primaryCategories: ['single-rose', 'mini-bouquet-keychain'],
    keywords: ['single', 'mini', 'keychain', 'crispello', 'gajra', 'rose'],
  },
]

export const RECIPIENTS: {
  id: RecipientId
  label: string
  categorySlugs: string[]
  excludedCategories: string[]
}[] = [
  {
    id: 'her',
    label: 'For Her',
    categorySlugs: [
      'girls',
      'bangles-jhumka',
      'wedding-nikah',
      'single-rose',
      'mini-bouquet-keychain',
      'chocolate',
      'hamper',
    ],
    excludedCategories: ['for-mans'],
  },
  {
    id: 'him',
    label: 'For Him',
    categorySlugs: ['for-mans', 'hamper', 'chocolate'],
    excludedCategories: ['girls', 'bangles-jhumka'],
  },
  {
    id: 'couple',
    label: 'Couples & Weddings',
    categorySlugs: ['wedding-nikah', 'hamper', 'chocolate', 'bangles-jhumka'],
    excludedCategories: [],
  },
  {
    id: 'anyone',
    label: 'Anyone Special',
    categorySlugs: [],
    excludedCategories: [],
  },
]

export const BUDGETS: {
  id: BudgetId
  label: string
  min: number
  max: number
}[] = [
  { id: 'under-899', label: 'Under ₹899', min: 0, max: 899 },
  { id: '900-1499', label: '₹900 – ₹1,499', min: 900, max: 1499 },
  { id: '1500-plus', label: '₹1,500 & Above', min: 1500, max: Infinity },
  { id: 'any', label: 'Any Budget', min: 0, max: Infinity },
]

export function matchesBudget(price: number, budgetId: BudgetId): boolean {
  const b = BUDGETS.find((item) => item.id === budgetId)
  if (!b) return true
  return price >= b.min && price <= b.max
}

export function isProductTrending(product: Product): boolean {
  if (product.isFastSelling) return true
  if (product.tags?.some((t) => t.toLowerCase() === 'trending')) return true
  if (product.categories.some((c) => c.toLowerCase() === 'trending')) return true
  return false
}

export function isProductNewArrival(product: Product, nowMs = Date.now()): boolean {
  if (product.tags?.some((t) => t.toLowerCase() === 'new-arrival' || t.toLowerCase() === 'new')) {
    return true
  }
  if (!product.createdAt) return false
  const createdMs = Date.parse(product.createdAt)
  if (!Number.isFinite(createdMs)) return false
  return nowMs - createdMs <= NEW_PRODUCT_WINDOW_DAYS * 24 * 60 * 60 * 1000
}

export function matchesProductAge(
  product: Product,
  age: ProductAgeFilter,
  nowMs = Date.now(),
): boolean {
  if (age === 'all') return true
  const isNew = isProductNewArrival(product, nowMs)
  return age === 'new' ? isNew : !isNew
}

export function compareProductsBySort(
  a: Product,
  b: Product,
  sort: DiscoverySortId,
  matchScoreBySlug?: Map<string, number>,
): number {
  if (sort === 'price-asc') return a.price - b.price
  if (sort === 'price-desc') return b.price - a.price
  if (sort === 'newest') {
    const aMs = a.createdAt ? Date.parse(a.createdAt) : 0
    const bMs = b.createdAt ? Date.parse(b.createdAt) : 0
    if (bMs !== aMs) return bMs - aMs
    return (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
  }
  if (sort === 'oldest') {
    const aMs = a.createdAt ? Date.parse(a.createdAt) : 0
    const bMs = b.createdAt ? Date.parse(b.createdAt) : 0
    if (aMs !== bMs) return aMs - bMs
    return (b.displayOrder ?? 0) - (a.displayOrder ?? 0)
  }
  if (sort === 'trending') {
    const trendDiff = Number(isProductTrending(b)) - Number(isProductTrending(a))
    if (trendDiff !== 0) return trendDiff
    const velDiff = (b.recentSalesCount ?? 0) - (a.recentSalesCount ?? 0)
    if (velDiff !== 0) return velDiff
    return Number(Boolean(b.bestSeller)) - Number(Boolean(a.bestSeller))
  }
  if (sort === 'best-match' && matchScoreBySlug) {
    const sDiff = (matchScoreBySlug.get(b.slug) ?? 0) - (matchScoreBySlug.get(a.slug) ?? 0)
    if (sDiff !== 0) return sDiff
  }
  const stockDiff = Number(b.inStock !== false) - Number(a.inStock !== false)
  if (stockDiff !== 0) return stockDiff
  const trendDiff = Number(isProductTrending(b)) - Number(isProductTrending(a))
  if (trendDiff !== 0) return trendDiff
  return Number(Boolean(b.bestSeller)) - Number(Boolean(a.bestSeller))
}

function scoreGiftCandidate(
  product: Product,
  occasion: OccasionId,
  recipient: RecipientId,
  budget: BudgetId,
): { score: number; exactBudget: boolean; reasons: string[] } {
  const occ = OCCASIONS.find((o) => o.id === occasion)
  const rec = RECIPIENTS.find((r) => r.id === recipient)
  const hay = `${product.name} ${product.description} ${(product.tags || []).join(' ')}`.toLowerCase()
  const reasons: string[] = []
  let score = 0

  if (occ) {
    const primaryHits = product.categories.filter((c) => occ.primaryCategories.includes(c)).length
    const secondaryHits = product.categories.filter((c) => occ.categorySlugs.includes(c)).length
    const kwHits = occ.keywords.filter((k) => hay.includes(k)).length
    if (primaryHits > 0 || kwHits > 0) {
      reasons.push(`Matches ${occ.label}`)
    }
    score += primaryHits * 5 + secondaryHits * 2 + Math.min(3, kwHits) * 2
  }

  if (rec && rec.categorySlugs.length > 0) {
    const excludedHit = product.categories.some((c) => rec.excludedCategories.includes(c))
    const recHits = product.categories.filter((c) => rec.categorySlugs.includes(c)).length
    const primaryRecMatch =
      (recipient === 'him' && (product.categories.includes('for-mans') || hay.includes("men's"))) ||
      (recipient === 'her' && product.categories.includes('girls')) ||
      (recipient === 'couple' && product.categories.includes('wedding-nikah'))

    if (excludedHit) {
      score -= 12
    } else if (primaryRecMatch) {
      score += 8
      reasons.push(`Tailored ${rec.label}`)
    } else if (recHits > 0) {
      score += recHits * 3
    } else {
      score -= 2
    }
  } else {
    score += 2
  }

  const exactBudget = matchesBudget(product.price, budget)
  if (budget !== 'any') {
    score += exactBudget ? 5 : -6
    if (exactBudget) reasons.push('Within Budget')
  }

  if (isProductTrending(product)) {
    score += 2
    reasons.push('Trending')
  } else if (product.bestSeller) {
    score += 1
  }

  return { score, exactBudget, reasons }
}

export function rankGiftMatches(
  products: Product[],
  occasion: OccasionId,
  recipient: RecipientId,
  budget: BudgetId,
): Product[] {
  return products
    .filter((p) => p.inStock !== false)
    .map((product) => ({
      product,
      ...scoreGiftCandidate(product, occasion, recipient, budget),
    }))
    .filter((entry) => entry.score > 0 && (budget === 'any' || entry.exactBudget))
    .sort((a, b) => b.score - a.score || a.product.price - b.product.price)
    .map((entry) => entry.product)
}

export type GiftFinderFilterOptions = {
  occasion: OccasionId
  recipient: RecipientId
  budget: BudgetId
  minPrice?: number | null
  maxPrice?: number | null
  category?: string | null
  age?: ProductAgeFilter
  trendingOnly?: boolean
  onSaleOnly?: boolean
  inStockOnly?: boolean
  shippingType?: 'all' | 'local-fresh' | 'pan-india'
  sort?: DiscoverySortId
}

export function filterAndSortGiftMatches(
  products: Product[],
  opts: GiftFinderFilterOptions,
): {
  matches: Product[]
  reasonsBySlug: Record<string, string[]>
  nearMatches: Product[]
} {
  const sort = opts.sort ?? 'best-match'
  const age = opts.age ?? 'all'
  const inStockOnly = opts.inStockOnly ?? true

  const scored = products
    .filter((p) => (inStockOnly ? p.inStock !== false : true))
    .map((product) => {
      const evalResult = scoreGiftCandidate(product, opts.occasion, opts.recipient, opts.budget)
      return { product, ...evalResult }
    })

  const scoreMap = new Map<string, number>(scored.map((e) => [e.product.slug, e.score]))
  const reasonsBySlug: Record<string, string[]> = {}
  for (const entry of scored) {
    reasonsBySlug[entry.product.slug] = entry.reasons
  }

  const exact = scored
    .filter((entry) => {
      const p = entry.product
      if (entry.score <= 0) return false
      if (opts.budget !== 'any' && !entry.exactBudget) return false
      if (typeof opts.minPrice === 'number' && p.price < opts.minPrice) return false
      if (typeof opts.maxPrice === 'number' && p.price > opts.maxPrice) return false
      if (opts.category && !p.categories.includes(opts.category)) return false
      if (!matchesProductAge(p, age)) return false
      if (opts.trendingOnly && !isProductTrending(p)) return false
      if (opts.onSaleOnly && !(p.originalPrice && p.originalPrice > p.price)) return false
      if (opts.shippingType && opts.shippingType !== 'all') {
        if ((p.shippingType ?? 'pan-india') !== opts.shippingType) return false
      }
      return true
    })
    .map((e) => e.product)
    .sort((a, b) => compareProductsBySort(a, b, sort, scoreMap))

  const nearMatches =
    exact.length === 0
      ? scored
          .filter((e) => e.product.inStock !== false && e.score > -2)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
          .map((e) => e.product)
      : []

  return { matches: exact, reasonsBySlug, nearMatches }
}
