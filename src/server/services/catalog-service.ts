import 'server-only'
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

/**
 * Every getter below tries MongoDB first (when MONGODB_URI is set) and falls
 * back to the bundled seed data otherwise — or if the DB call fails — so the
 * app always renders. Docs are mapped to the same plain types the UI expects.
 */

function toProduct(doc: any): Product {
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
    originalPrice: doc.originalPrice,
    seoTitle: doc.seoTitle,
    seoDescription: doc.seoDescription,
  }
}

function toCategory(doc: any): Category {
  return {
    slug: doc.slug,
    label: doc.label,
    name: doc.name,
    blurb: doc.blurb ?? '',
  }
}

/* ----------------------------- Products ----------------------------- */

export async function getProducts(): Promise<Product[]> {
  if (!isDbEnabled()) return seedProducts
  try {
    await connectToDatabase()
    const docs = await ProductModel.find({ active: { $ne: false } })
      .sort({ createdAt: -1 })
      .lean()
    return docs.length ? docs.map(toProduct) : seedProducts
  } catch (error) {
    console.error('[v0] getProducts fell back to seed:', error)
    return seedProducts
  }
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  if (!isDbEnabled()) return seedProducts.find((p) => p.slug === slug) ?? null
  try {
    await connectToDatabase()
    const doc = await ProductModel.findOne({ slug }).lean()
    return doc ? toProduct(doc) : (seedProducts.find((p) => p.slug === slug) ?? null)
  } catch (error) {
    console.error('[v0] getProductBySlug fell back to seed:', error)
    return seedProducts.find((p) => p.slug === slug) ?? null
  }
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
  return all
    .filter((p) => p.slug !== product.slug && p.categories.includes(primary))
    .slice(0, limit)
}

/* ---------------------------- Categories ---------------------------- */

export async function getCategories(): Promise<Category[]> {
  if (!isDbEnabled()) return seedCategories
  try {
    await connectToDatabase()
    const docs = await CategoryModel.find().sort({ order: 1, createdAt: 1 }).lean()
    return docs.length ? docs.map(toCategory) : seedCategories
  } catch (error) {
    console.error('[v0] getCategories fell back to seed:', error)
    return seedCategories
  }
}

export async function getCategoryBySlug(slug: string): Promise<Category | null> {
  const all = await getCategories()
  return all.find((c) => c.slug === slug) ?? null
}

/* --------------------------- Site content --------------------------- */

export type { SiteContent }
export { defaultSiteContent }

export async function getSiteContent(): Promise<SiteContent> {
  if (!isDbEnabled()) return defaultSiteContent
  try {
    await connectToDatabase()
    const doc = await SiteContentModel.findOne({ key: 'site' }).lean<{ value: Partial<SiteContent> }>()
    return { ...defaultSiteContent, ...(doc?.value ?? {}) }
  } catch (error) {
    console.error('[v0] getSiteContent fell back to default:', error)
    return defaultSiteContent
  }
}
