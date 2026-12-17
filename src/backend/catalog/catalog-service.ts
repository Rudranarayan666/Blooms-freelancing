import { cachedFetch } from '@/backend/cache/ttl-cache'
import { connectToDatabase } from '@/backend/database/mongodb'
import { CategoryModel, OrderModel, ProductModel, SiteContentModel } from '@/backend/database/models'
import { isDbEnabled } from '@/backend/config/env'
import {
  products as seedProducts,
  categories as seedCategories,
  defaultSiteContent,
} from '@/backend/database/seed/catalog-data'
import { getSiteSettings, SETTINGS_CACHE_TAG } from '@/backend/catalog/pricing-service'
import { BUDGETS, OCCASIONS, type BudgetId, type OccasionId } from '@/shared/config/discovery'
import type { AdminProduct, Category, Product, ProductVariant } from '@/shared/types/catalog'
import type { SiteContent } from '@/shared/types/site'

export const CATALOG_CACHE_TAGS = {
  products: 'products',
  categories: 'categories',
  siteContent: 'site-content',
} as const

const isBuildPhase = () => process.env.NEXT_PHASE === 'phase-production-build'

const PUBLIC_PRODUCT_FILTER = {
  active: { $ne: false },
  status: { $nin: ['draft', 'archived'] },
} as const

export type RawVariantDoc = {
  id: string
  name: string
  sku?: string | null
  colour?: string | null
  price?: number | null
  originalPrice?: number | null
  inStock?: boolean | null
  stockQuantity?: number | null
}

export type RawProductDoc = {
  slug: string
  sku?: string | null
  name: string
  costPrice?: number | null
  price: number
  images?: string[] | null
  categories?: string[] | null
  subcategories?: string[] | null
  tags?: string[] | null
  displayOrder?: number | null
  status?: 'published' | 'draft' | 'archived' | null
  variants?: RawVariantDoc[] | null
  description?: string | null
  productDetails?: string[] | null
  pleaseNote?: string | null
  availability?: 'in-stock' | 'made-to-order' | null
  bestSeller?: boolean | null
  inStock?: boolean | null
  active?: boolean | null
  stockQuantity?: number | null
  trackInventory?: boolean | null
  lowStockThreshold?: number | null
  shippingType?: 'local-fresh' | 'pan-india' | null
  isHamperBase?: boolean | null
  isHamperAddon?: boolean | null
  weightGrams?: number | null
  dimensionsCm?: { length?: number | null; breadth?: number | null; height?: number | null } | null
  ratingAvg?: number | null
  ratingCount?: number | null
  originalPrice?: number | null
  discountAmount?: number | null
  discountPercent?: number | null
  partialPaymentEnabled?: boolean | null
  minAdvancePercent?: number | null
  seoTitle?: string | null
  seoDescription?: string | null
  createdAt?: Date | string | null
}

type RawCategoryDoc = {
  slug: string
  label: string
  name: string
  icon?: string
  blurb?: string
  parentSlug?: string
  featured?: boolean
  showOnHomepage?: boolean
  order?: number
  active?: boolean
  seoTitle?: string
  seoDescription?: string
}

export function toProduct(doc: RawProductDoc, salesCount = 0): Product {
  const createdIso = doc.createdAt ? new Date(doc.createdAt).toISOString() : undefined
  const taggedTrending = Boolean(
    doc.tags?.some((t) => t.toLowerCase() === 'trending') ||
      doc.categories?.some((c) => c.toLowerCase() === 'trending'),
  )
  const isFastSelling = salesCount >= 3 || taggedTrending
  const normalizedVariants: ProductVariant[] | undefined = doc.variants?.length
    ? doc.variants.map((v) => ({
        id: v.id,
        name: v.name,
        ...(v.sku ? { sku: v.sku } : {}),
        ...(v.colour ? { colour: v.colour } : {}),
        ...(typeof v.price === 'number' ? { price: v.price } : {}),
        ...(typeof v.originalPrice === 'number' ? { originalPrice: v.originalPrice } : {}),
        ...(typeof v.inStock === 'boolean' ? { inStock: v.inStock } : {}),
        ...(typeof v.stockQuantity === 'number' ? { stockQuantity: v.stockQuantity } : {}),
      }))
    : undefined

  return {
    slug: doc.slug,
    ...(doc.sku ? { sku: doc.sku } : {}),
    name: doc.name,
    price: doc.price,
    images: doc.images?.length ? doc.images : [],
    categories: doc.categories ?? [],
    ...(doc.subcategories?.length ? { subcategories: doc.subcategories } : {}),
    ...(doc.tags?.length ? { tags: doc.tags } : {}),
    ...(typeof doc.displayOrder === 'number' ? { displayOrder: doc.displayOrder } : {}),
    status: doc.status ?? (doc.active === false ? 'archived' : 'published'),
    ...(normalizedVariants?.length ? { variants: normalizedVariants } : {}),
    description: doc.description ?? '',
    productDetails: doc.productDetails ?? [],
    pleaseNote: doc.pleaseNote ?? '',
    availability: doc.availability ?? 'in-stock',
    bestSeller: Boolean(doc.bestSeller),
    inStock: doc.inStock ?? true,
    active: doc.active ?? true,
    stockQuantity: doc.stockQuantity ?? 0,
    trackInventory: Boolean(doc.trackInventory),
    lowStockThreshold: doc.lowStockThreshold ?? 3,
    shippingType: doc.shippingType ?? 'pan-india',
    isHamperBase: Boolean(doc.isHamperBase),
    isHamperAddon: doc.isHamperAddon ?? true,
    weightGrams: doc.weightGrams ?? 500,
    ...(typeof doc.dimensionsCm?.length === 'number' &&
    doc.dimensionsCm?.breadth &&
    doc.dimensionsCm?.height
      ? {
          dimensionsCm: {
            length: doc.dimensionsCm.length,
            breadth: doc.dimensionsCm.breadth,
            height: doc.dimensionsCm.height,
          },
        }
      : {}),
    ratingAvg: doc.ratingAvg ?? 0,
    ratingCount: doc.ratingCount ?? 0,
    ...(salesCount > 0 ? { recentSalesCount: salesCount } : {}),
    isFastSelling,
    ...(createdIso ? { createdAt: createdIso } : {}),
    ...(typeof doc.originalPrice === 'number' ? { originalPrice: doc.originalPrice } : {}),
    ...(typeof doc.discountAmount === 'number' ? { discountAmount: doc.discountAmount } : {}),
    ...(typeof doc.discountPercent === 'number' ? { discountPercent: doc.discountPercent } : {}),
    partialPaymentEnabled: Boolean(doc.partialPaymentEnabled),
    ...(typeof doc.minAdvancePercent === 'number'
      ? { minAdvancePercent: doc.minAdvancePercent }
      : {}),
    ...(doc.seoTitle ? { seoTitle: doc.seoTitle } : {}),
    ...(doc.seoDescription ? { seoDescription: doc.seoDescription } : {}),
  }
}

export function toAdminProduct(doc: RawProductDoc, includeCostPrice = true): AdminProduct {
  const base = toProduct(doc)
  if (!includeCostPrice || typeof doc.costPrice !== 'number') {
    return base
  }
  return { ...base, costPrice: doc.costPrice }
}

function toCategory(doc: RawCategoryDoc): Category {
  return {
    slug: doc.slug,
    label: doc.label,
    name: doc.name,
    ...(doc.icon ? { icon: doc.icon } : {}),
    blurb: doc.blurb ?? '',
    ...(doc.parentSlug ? { parentSlug: doc.parentSlug } : {}),
    featured: Boolean(doc.featured),
    showOnHomepage: doc.showOnHomepage ?? true,
    ...(typeof doc.order === 'number' ? { order: doc.order } : {}),
    active: doc.active ?? true,
    ...(doc.seoTitle ? { seoTitle: doc.seoTitle } : {}),
    ...(doc.seoDescription ? { seoDescription: doc.seoDescription } : {}),
  }
}

/* ----------------------------- Products ----------------------------- */

const fetchFastSellingSalesMap = () =>
  cachedFetch(
    'catalog-fast-selling-v1',
    300,
    [CATALOG_CACHE_TAGS.products],
    async (): Promise<Record<string, number>> => {
      await connectToDatabase()
      const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
      const rows = await OrderModel.aggregate<{ _id: string; units: number }>([
        {
          $match: {
            createdAt: { $gte: cutoff },
            status: { $nin: ['cancelled', 'refunded'] },
            $or: [
              { paymentStatus: 'paid' },
              { status: { $in: ['confirmed', 'preparing', 'ready-for-dispatch', 'out-for-delivery', 'delivered'] } },
            ],
          },
        },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.slug',
            units: { $sum: '$items.quantity' },
          },
        },
      ])
      const out: Record<string, number> = {}
      for (const r of rows) {
        if (r._id && r.units > 0) out[r._id] = r.units
      }
      return out
    },
  )

const fetchCachedProducts = () =>
  cachedFetch(
    'catalog-products-v3',
    300,
    [CATALOG_CACHE_TAGS.products],
    async (): Promise<Product[]> => {
      await connectToDatabase()
      const [docs, salesMap] = await Promise.all([
        ProductModel.find(PUBLIC_PRODUCT_FILTER)
          .select('-__v -costPrice')
          .sort({ displayOrder: 1, createdAt: -1 })
          .lean<RawProductDoc[]>(),
        fetchFastSellingSalesMap().catch(() => ({} as Record<string, number>)),
      ])
      return docs.map((d) => toProduct(d, salesMap[d.slug] ?? 0))
    },
  )

export async function getProducts(): Promise<Product[]> {
  if (!isDbEnabled()) return seedProducts
  try {
    return await fetchCachedProducts()
  } catch (error) {
    console.error('[catalog] getProducts failed:', error)
    if (isBuildPhase()) return []
    throw error
  }
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  if (!isDbEnabled()) {
    return seedProducts.find((p) => p.slug === slug) ?? null
  }
  const all = await getProducts()
  const match = all.find((p) => p.slug === slug)
  if (match) return match
  try {
    await connectToDatabase()
    const doc = await ProductModel.findOne({ slug, ...PUBLIC_PRODUCT_FILTER })
      .select('-__v -costPrice')
      .lean<RawProductDoc>()
    return doc ? toProduct(doc) : null
  } catch (error) {
    console.error('[catalog] getProductBySlug failed:', error)
    if (isBuildPhase()) return null
    throw error
  }
}

/**
 * Uncached live lookup for checkout price & stock verification.
 */
export async function getLiveProductForCheckout(slug: string): Promise<Product | null> {
  if (!isDbEnabled()) return seedProducts.find((p) => p.slug === slug) ?? null
  await connectToDatabase()
  const doc = await ProductModel.findOne({ slug, ...PUBLIC_PRODUCT_FILTER })
    .select('-__v -costPrice')
    .lean<RawProductDoc>()
  return doc ? toProduct(doc) : null
}

export async function getProductsByCategory(categorySlug: string): Promise<Product[]> {
  const all = await getProducts()
  return all.filter((p) => p.categories.includes(categorySlug))
}

export async function getBestSellers(): Promise<Product[]> {
  const all = await getProducts()
  return all.filter((p) => p.bestSeller && p.inStock !== false)
}

export async function getRelatedProducts(product: Product, limit = 4): Promise<Product[]> {
  const all = await getProducts()
  const primary = product.categories[0]
  const matches = all.filter((p) => p.slug !== product.slug && p.categories.includes(primary))
  if (matches.length >= limit) return matches.slice(0, limit)
  const fallback = all.filter((p) => p.slug !== product.slug && !matches.some((m) => m.slug === p.slug))
  return [...matches, ...fallback].slice(0, limit)
}

export async function getAllProductsForAdmin(includeCostPrice = true): Promise<AdminProduct[]> {
  if (!isDbEnabled()) return seedProducts
  try {
    await connectToDatabase()
    const docs = await ProductModel.find()
      .select(includeCostPrice ? '-__v' : '-__v -costPrice')
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean<RawProductDoc[]>()
    return docs.map((d) => toAdminProduct(d, includeCostPrice))
  } catch (error) {
    console.error('[catalog] getAllProductsForAdmin failed:', error)
    return seedProducts
  }
}

/* ---------------------------- Categories ---------------------------- */

const fetchCachedCategories = () =>
  cachedFetch(
    'catalog-categories-v2',
    300,
    [CATALOG_CACHE_TAGS.categories],
    async (): Promise<Category[]> => {
      await connectToDatabase()
      const docs = await CategoryModel.find()
        .select('-__v')
        .sort({ order: 1, createdAt: 1 })
        .lean<RawCategoryDoc[]>()
      return docs.map(toCategory)
    },
  )

export async function getCategories(): Promise<Category[]> {
  if (!isDbEnabled()) return seedCategories
  try {
    return await fetchCachedCategories()
  } catch (error) {
    console.error('[catalog] getCategories failed:', error)
    if (isBuildPhase()) return []
    throw error
  }
}

export async function getCategoryBySlug(slug: string): Promise<Category | null> {
  const all = await getCategories()
  return all.find((c) => c.slug === slug) ?? null
}

/* --------------------------- Site content --------------------------- */

export type { SiteContent }
export { defaultSiteContent }

const fetchCachedSiteContent = () =>
  cachedFetch(
    'catalog-site-content-v2',
    300,
    [CATALOG_CACHE_TAGS.siteContent, SETTINGS_CACHE_TAG],
    async (): Promise<SiteContent> => {
      await connectToDatabase()
      const [doc, settings] = await Promise.all([
        SiteContentModel.findOne({ key: 'site' })
          .select('value -_id')
          .lean<{ value: Partial<SiteContent> }>(),
        getSiteSettings(),
      ])
      const content: SiteContent = { ...defaultSiteContent, ...(doc?.value ?? {}) }
      // Store Settings is the single source of truth for contact details and
      // local delivery charges so admin changes always reach the storefront.
      return {
        ...content,
        contactPhone: settings.contactPhone || content.contactPhone,
        contactEmail: settings.contactEmail || content.contactEmail,
        contactAddress: settings.contactAddress || content.contactAddress,
        deliveryFee: settings.localShippingFee,
        freeDeliveryAbove: settings.freeShippingThresholdLocal,
        showFloatingWhatsApp: settings.showFloatingWhatsApp,
      }
    },
  )

export async function getSiteContent(): Promise<SiteContent> {
  if (!isDbEnabled()) return defaultSiteContent
  try {
    return await fetchCachedSiteContent()
  } catch (error) {
    console.error('[catalog] getSiteContent fell back to default:', error)
    return defaultSiteContent
  }
}

export type CatalogQueryInput = {
  q?: string
  category?: string
  occasion?: OccasionId
  budget?: BudgetId
  minPrice?: number
  maxPrice?: number
  age?: 'all' | 'new' | 'older'
  trendingOnly?: boolean
  sort?: 'featured' | 'newest' | 'oldest' | 'trending' | 'price-asc' | 'price-desc'
  inStockOnly?: boolean
  shippingType?: 'local-fresh' | 'pan-india'
  page?: number
  limit?: number
}

export async function queryCatalogPaginated(input: CatalogQueryInput) {
  const page = Math.max(1, input.page ?? 1)
  const limit = Math.min(50, Math.max(1, input.limit ?? 20))
  const occasionCfg = input.occasion ? OCCASIONS.find((o) => o.id === input.occasion) : undefined
  const budgetCfg = input.budget ? BUDGETS.find((b) => b.id === input.budget) : undefined
  const qLower = input.q?.trim().toLowerCase() ?? ''
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

  if (!isDbEnabled()) {
    let list = [...seedProducts]
    if (input.category) list = list.filter((p) => p.categories.includes(input.category!))
    if (occasionCfg) {
      list = list.filter((p) => p.categories.some((c) => occasionCfg.categorySlugs.includes(c)))
    }
    if (budgetCfg && budgetCfg.id !== 'any') {
      list = list.filter((p) => p.price >= budgetCfg.min && p.price <= budgetCfg.max)
    }
    if (typeof input.minPrice === 'number') list = list.filter((p) => p.price >= input.minPrice!)
    if (typeof input.maxPrice === 'number') list = list.filter((p) => p.price <= input.maxPrice!)
    if (input.inStockOnly) list = list.filter((p) => p.inStock !== false)
    if (input.trendingOnly) {
      list = list.filter((p) => p.isFastSelling || p.tags?.includes('trending') || p.bestSeller)
    }
    if (input.shippingType) list = list.filter((p) => (p.shippingType ?? 'pan-india') === input.shippingType)
    if (qLower) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(qLower) ||
          p.description.toLowerCase().includes(qLower) ||
          p.categories.some((c) => c.toLowerCase().includes(qLower)),
      )
    }
    if (input.sort === 'price-asc') list.sort((a, b) => a.price - b.price)
    else if (input.sort === 'price-desc') list.sort((a, b) => b.price - a.price)
    else if (input.sort === 'trending') {
      list.sort(
        (a, b) =>
          (b.recentSalesCount ?? 0) - (a.recentSalesCount ?? 0) ||
          Number(Boolean(b.bestSeller)) - Number(Boolean(a.bestSeller)),
      )
    } else if (input.sort === 'featured') {
      list.sort((a, b) => Number(Boolean(b.bestSeller)) - Number(Boolean(a.bestSeller)))
    }

    const total = list.length
    const paged = list.slice((page - 1) * limit, page * limit)
    return {
      products: paged,
      categories: seedCategories,
      pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    }
  }

  await connectToDatabase()
  const salesMap = await fetchFastSellingSalesMap().catch(() => ({} as Record<string, number>))
  const filter: Record<string, unknown> = { ...PUBLIC_PRODUCT_FILTER }
  if (input.category) {
    filter.categories = input.category
  }
  if (occasionCfg) {
    filter.categories = input.category
      ? { $all: [input.category], $in: occasionCfg.categorySlugs }
      : { $in: occasionCfg.categorySlugs }
  }
  const priceCond: Record<string, number> = {}
  if (budgetCfg && budgetCfg.id !== 'any') {
    priceCond.$gte = budgetCfg.min
    if (Number.isFinite(budgetCfg.max)) priceCond.$lte = budgetCfg.max
  }
  if (typeof input.minPrice === 'number') {
    priceCond.$gte = Math.max(priceCond.$gte ?? 0, input.minPrice)
  }
  if (typeof input.maxPrice === 'number') {
    priceCond.$lte = priceCond.$lte !== undefined ? Math.min(priceCond.$lte, input.maxPrice) : input.maxPrice
  }
  if (Object.keys(priceCond).length > 0) {
    filter.price = priceCond
  }
  if (input.age === 'new') {
    filter.createdAt = { $gte: thirtyDaysAgo }
  } else if (input.age === 'older') {
    filter.createdAt = { $lt: thirtyDaysAgo }
  }
  if (input.trendingOnly) {
    const hotSlugs = Object.entries(salesMap)
      .filter(([, units]) => units >= 3)
      .map(([slug]) => slug)
    filter.$and = [
      ...(Array.isArray(filter.$and) ? (filter.$and as unknown[]) : []),
      {
        $or: [
          ...(hotSlugs.length ? [{ slug: { $in: hotSlugs } }] : []),
          { tags: 'trending' },
          { categories: 'trending' },
        ],
      },
    ]
  }
  if (input.inStockOnly) {
    filter.inStock = { $ne: false }
  }
  if (input.shippingType) {
    filter.shippingType = input.shippingType
  }
  if (qLower) {
    const escaped = qLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const rx = new RegExp(escaped, 'i')
    filter.$or = [{ name: rx }, { description: rx }, { categories: rx }, { tags: rx }]
  }

  const sortMap: Record<string, Record<string, 1 | -1>> = {
    featured: { displayOrder: 1, bestSeller: -1, createdAt: -1 },
    trending: { bestSeller: -1, createdAt: -1 },
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    'price-asc': { price: 1, createdAt: -1 },
    'price-desc': { price: -1, createdAt: -1 },
  }
  const sortOrder = sortMap[input.sort ?? 'featured'] ?? sortMap.featured

  const [docs, total, categories] = await Promise.all([
    ProductModel.find(filter)
      .select('-__v -costPrice')
      .sort(sortOrder)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<RawProductDoc[]>(),
    ProductModel.countDocuments(filter),
    getCategories(),
  ])

  let mapped = docs.map((d) => toProduct(d, salesMap[d.slug] ?? 0))
  if (input.sort === 'trending') {
    mapped = mapped.sort(
      (a, b) =>
        (b.recentSalesCount ?? 0) - (a.recentSalesCount ?? 0) ||
        Number(Boolean(b.isFastSelling)) - Number(Boolean(a.isFastSelling)) ||
        Number(Boolean(b.bestSeller)) - Number(Boolean(a.bestSeller)),
    )
  }

  return {
    products: mapped,
    categories,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  }
}
