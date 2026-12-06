import 'server-only'
import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { connectToDatabase } from '@/server/database/mongodb'
import { CategoryModel, ProductModel, SiteContentModel } from '@/server/database/models'
import { isDbEnabled } from '@/config/env'
import {
  products as seedProducts,
  categories as seedCategories,
  defaultSiteContent,
} from '@/server/seed/catalog-data'
import type { Product, Category } from '@/types/catalog'
import type { SiteContent } from '@/types/site'

export const CATALOG_CACHE_TAGS = {
  products: 'products',
  categories: 'categories',
  siteContent: 'site-content',
} as const

type RawProductDoc = {
  slug: string
  name: string
  price: number
  images?: string[]
  categories?: string[]
  description?: string
  productDetails?: string[]
  pleaseNote?: string
  availability?: 'in-stock' | 'made-to-order'
  bestSeller?: boolean
  inStock?: boolean
  stockQuantity?: number
  active?: boolean
  originalPrice?: number
  seoTitle?: string
  seoDescription?: string
}

type RawCategoryDoc = {
  slug: string
  label: string
  name: string
  icon?: string
  blurb?: string
  order?: number
  seoTitle?: string
  seoDescription?: string
}

function toProduct(doc: RawProductDoc): Product {
  return {
    slug: doc.slug,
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
    stockQuantity: doc.stockQuantity ?? 0,
    active: doc.active ?? true,
    originalPrice: doc.originalPrice,
    seoTitle: doc.seoTitle,
    seoDescription: doc.seoDescription,
  }
}

function toCategory(doc: RawCategoryDoc): Category {
  return {
    slug: doc.slug,
    label: doc.label,
    name: doc.name,
    ...(doc.icon ? { icon: doc.icon } : {}),
    blurb: doc.blurb ?? '',
    order: doc.order ?? 0,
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
    return docs.length ? docs.map(toProduct) : seedProducts
  },
  ['catalog-products-v1'],
  { tags: [CATALOG_CACHE_TAGS.products], revalidate: 300 },
)

export const getProducts = cache(async (): Promise<Product[]> => {
  if (!isDbEnabled()) return seedProducts
  try {
    return await fetchCachedProducts()
  } catch (error) {
    console.error('[catalog] getProducts fell back to seed:', error)
    return seedProducts
  }
})

export const getProductBySlug = cache(async (slug: string): Promise<Product | null> => {
  const all = await getProducts()
  const match = all.find((p) => p.slug === slug)
  if (match) return match
  if (!isDbEnabled()) return seedProducts.find((p) => p.slug === slug) ?? null
  try {
    await connectToDatabase()
    const doc = await ProductModel.findOne({ slug, active: { $ne: false } })
      .select('-__v')
      .lean<RawProductDoc>()
    return doc ? toProduct(doc) : null
  } catch (error) {
    console.error('[catalog] getProductBySlug fell back to seed:', error)
    return seedProducts.find((p) => p.slug === slug) ?? null
  }
})

/** Admin-only uncached product list including archived (`active: false`) items. */
export async function getAllProductsForAdmin(): Promise<Product[]> {
  if (!isDbEnabled()) return seedProducts.map((p) => ({ ...p, active: true }))
  try {
    await connectToDatabase()
    const docs = await ProductModel.find().select('-__v').sort({ createdAt: -1 }).lean<RawProductDoc[]>()
    return docs.length ? docs.map(toProduct) : seedProducts.map((p) => ({ ...p, active: true }))
  } catch (error) {
    console.error('[catalog] getAllProductsForAdmin error:', error)
    return seedProducts.map((p) => ({ ...p, active: true }))
  }
}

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
  const cats = new Set(product.categories)
  return all
    .filter((p) => p.slug !== product.slug && p.inStock !== false)
    .map((p) => ({
      product: p,
      shared: p.categories.filter((c) => cats.has(c)).length,
      best: p.bestSeller ? 1 : 0,
    }))
    .sort((a, b) => b.shared - a.shared || b.best - a.best)
    .slice(0, limit)
    .map((entry) => entry.product)
}

/* ---------------------------- Categories ---------------------------- */

const fetchCachedCategories = unstable_cache(
  async (): Promise<Category[]> => {
    await connectToDatabase()
    const docs = await CategoryModel.find()
      .select('-__v')
      .sort({ order: 1, createdAt: 1 })
      .lean<RawCategoryDoc[]>()
    return docs.length ? docs.map(toCategory) : seedCategories
  },
  ['catalog-categories-v1'],
  { tags: [CATALOG_CACHE_TAGS.categories], revalidate: 300 },
)

export const getCategories = cache(async (): Promise<Category[]> => {
  if (!isDbEnabled()) return seedCategories
  try {
    return await fetchCachedCategories()
  } catch (error) {
    console.error('[catalog] getCategories fell back to seed:', error)
    return seedCategories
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
