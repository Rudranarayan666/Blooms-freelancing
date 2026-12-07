import 'server-only'
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { connectToDatabase } from '@/backend/database/mongodb'
import { CategoryModel, ProductModel, SiteContentModel } from '@/backend/database/models'
import { isDbEnabled } from '@/backend/config/env'
import {
  products as seedProducts,
  categories as seedCategories,
  defaultSiteContent,
} from '@/backend/database/seed/catalog-data'
import { BUDGETS, OCCASIONS, type BudgetId, type OccasionId } from '@/frontend/features/catalog/discovery-config'
import type { Product, Category } from '@/shared/types/catalog'
import type { SiteContent } from '@/shared/types/site'

export const CATALOG_CACHE_TAGS = {
  products: 'products',
  categories: 'categories',
  siteContent: 'site-content',
} as const

const isBuildPhase = () => process.env.NEXT_PHASE === 'phase-production-build'

export type RawProductDoc = {
  slug: string
  sku?: string | null
  name: string
  price: number
  images?: string[] | null
  categories?: string[] | null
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
  seoTitle?: string | null
  seoDescription?: string | null
}

type RawCategoryDoc = {
  slug: string
  label: string
  name: string
  icon?: string
  blurb?: string
  order?: number
  active?: boolean
  seoTitle?: string
  seoDescription?: string
}

export function toProduct(doc: RawProductDoc): Product {
  return {
    slug: doc.slug,
    ...(doc.sku ? { sku: doc.sku } : {}),
    name: doc.name,
    price: doc.price,
    images: doc.images?.length ? doc.images : ['/products/red-rose-bouquet.png'],
    categories: doc.categories ?? [],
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
    isHamperAddon: Boolean(doc.isHamperAddon),
    weightGrams: doc.weightGrams ?? 500,
    ...(doc.dimensionsCm?.length && doc.dimensionsCm?.breadth && doc.dimensionsCm?.height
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
    ...(typeof doc.originalPrice === 'number' ? { originalPrice: doc.originalPrice } : {}),
    ...(doc.seoTitle ? { seoTitle: doc.seoTitle } : {}),
    ...(doc.seoDescription ? { seoDescription: doc.seoDescription } : {}),
  }
}

function toCategory(doc: RawCategoryDoc): Category {
  return {
    slug: doc.slug,
    label: doc.label,
    name: doc.name,
    ...(doc.icon ? { icon: doc.icon } : {}),
    blurb: doc.blurb ?? '',
    ...(typeof doc.order === 'number' ? { order: doc.order } : {}),
    active: doc.active ?? true,
    ...(doc.seoTitle ? { seoTitle: doc.seoTitle } : {}),
    ...(doc.seoDescription ? { seoDescription: doc.seoDescription } : {}),
  }
}

/* ----------------------------- Products ----------------------------- */

const fetchCachedProducts = unstable_cache(
  async (): Promise<Product[]> => {
    await connectToDatabase()
    const docs = await ProductModel.find({ active: { $ne: false } })
      .select('-__v')
      .sort({ createdAt: -1 })
      .lean<RawProductDoc[]>()
    return docs.map(toProduct)
  },
  ['catalog-products-v2'],
  { tags: [CATALOG_CACHE_TAGS.products], revalidate: 300 },
)

export const getProducts = cache(async (): Promise<Product[]> => {
  if (!isDbEnabled()) return seedProducts
  try {
    return await fetchCachedProducts()
  } catch (error) {
    console.error('[catalog] getProducts failed:', error)
    if (isBuildPhase()) return []
    throw error
  }
})

export const getProductBySlug = cache(async (slug: string): Promise<Product | null> => {
  if (!isDbEnabled()) {
    return seedProducts.find((p) => p.slug === slug) ?? null
  }
  const all = await getProducts()
  const match = all.find((p) => p.slug === slug)
  if (match) return match
  try {
    await connectToDatabase()
    const doc = await ProductModel.findOne({ slug, active: { $ne: false } })
      .select('-__v')
      .lean<RawProductDoc>()
    return doc ? toProduct(doc) : null
  } catch (error) {
    console.error('[catalog] getProductBySlug failed:', error)
    if (isBuildPhase()) return null
    throw error
  }
})

/**
 * Uncached live lookup for checkout price & stock verification.
 */
export async function getLiveProductForCheckout(slug: string): Promise<Product | null> {
  if (!isDbEnabled()) return seedProducts.find((p) => p.slug === slug) ?? null
  await connectToDatabase()
  const doc = await ProductModel.findOne({ slug, active: { $ne: false } })
    .select('-__v')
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

export async function getAllProductsForAdmin(): Promise<Product[]> {
  if (!isDbEnabled()) return seedProducts
  try {
    await connectToDatabase()
    const docs = await ProductModel.find()
      .select('-__v')
      .sort({ createdAt: -1 })
      .lean<RawProductDoc[]>()
    return docs.map(toProduct)
  } catch (error) {
    console.error('[catalog] getAllProductsForAdmin failed:', error)
    return seedProducts
  }
}

/* ---------------------------- Categories ---------------------------- */

const fetchCachedCategories = unstable_cache(
  async (): Promise<Category[]> => {
    await connectToDatabase()
    const docs = await CategoryModel.find()
      .select('-__v')
      .sort({ order: 1, createdAt: 1 })
      .lean<RawCategoryDoc[]>()
    return docs.map(toCategory)
  },
  ['catalog-categories-v2'],
  { tags: [CATALOG_CACHE_TAGS.categories], revalidate: 300 },
)

export const getCategories = cache(async (): Promise<Category[]> => {
  if (!isDbEnabled()) return seedCategories
  try {
    return await fetchCachedCategories()
  } catch (error) {
    console.error('[catalog] getCategories failed:', error)
    if (isBuildPhase()) return []
    throw error
  }
})

export async function getCategoryBySlug(slug: string): Promise<Category | null> {
  const all = await getCategories()
  return all.find((c) => c.slug === slug) ?? null
}

/* --------------------------- Site content --------------------------- */

export type { SiteContent }
export { defaultSiteContent }

const fetchCachedSiteContent = unstable_cache(
  async (): Promise<SiteContent> => {
    await connectToDatabase()
    const doc = await SiteContentModel.findOne({ key: 'site' })
      .select('value -_id')
      .lean<{ value: Partial<SiteContent> }>()
    return { ...defaultSiteContent, ...(doc?.value ?? {}) }
  },
  ['catalog-site-content-v1'],
  { tags: [CATALOG_CACHE_TAGS.siteContent], revalidate: 300 },
)

export const getSiteContent = cache(async (): Promise<SiteContent> => {
  if (!isDbEnabled()) return defaultSiteContent
  try {
    return await fetchCachedSiteContent()
  } catch (error) {
    console.error('[catalog] getSiteContent fell back to default:', error)
    return defaultSiteContent
  }
})

export type CatalogQueryInput = {
  q?: string
  category?: string
  occasion?: OccasionId
  budget?: BudgetId
  sort?: 'featured' | 'newest' | 'price-asc' | 'price-desc'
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

  if (!isDbEnabled()) {
    let list = [...seedProducts]
    if (input.category) list = list.filter((p) => p.categories.includes(input.category!))
    if (occasionCfg) {
      list = list.filter((p) => p.categories.some((c) => occasionCfg.categorySlugs.includes(c)))
    }
    if (budgetCfg && budgetCfg.id !== 'any') {
      list = list.filter((p) => p.price >= budgetCfg.min && p.price <= budgetCfg.max)
    }
    if (input.inStockOnly) list = list.filter((p) => p.inStock !== false)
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
    else if (input.sort === 'featured') {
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
  const filter: Record<string, unknown> = { active: { $ne: false } }
  if (input.category) {
    filter.categories = input.category
  }
  if (occasionCfg) {
    filter.categories = input.category
      ? { $all: [input.category], $in: occasionCfg.categorySlugs }
      : { $in: occasionCfg.categorySlugs }
  }
  if (budgetCfg && budgetCfg.id !== 'any') {
    const priceCond: Record<string, number> = { $gte: budgetCfg.min }
    if (Number.isFinite(budgetCfg.max)) priceCond.$lte = budgetCfg.max
    filter.price = priceCond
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
    filter.$or = [{ name: rx }, { description: rx }, { categories: rx }]
  }

  const sortMap: Record<string, Record<string, 1 | -1>> = {
    featured: { bestSeller: -1, createdAt: -1 },
    newest: { createdAt: -1 },
    'price-asc': { price: 1, createdAt: -1 },
    'price-desc': { price: -1, createdAt: -1 },
  }
  const sortOrder = sortMap[input.sort ?? 'featured'] ?? sortMap.featured

  const [docs, total, categories] = await Promise.all([
    ProductModel.find(filter)
      .select('-__v')
      .sort(sortOrder)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<RawProductDoc[]>(),
    ProductModel.countDocuments(filter),
    getCategories(),
  ])

  return {
    products: docs.map(toProduct),
    categories,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  }
}
