import 'server-only'
import { connectToDatabase } from '@/backend/database/mongodb'
import {
  CategoryModel,
  HamperConfigModel,
  ProductModel,
  SiteContentModel,
  SiteSettingsModel,
} from '@/backend/database/models'
import { isDbEnabled } from '@/backend/config/env'
import {
  categories as seedCategories,
  defaultHamperConfigs,
  defaultSiteContent,
  products as seedProducts,
} from '@/backend/database/seed/catalog-data'
import { DEFAULT_SITE_SETTINGS } from '@/shared/types/commerce'

function inferShippingType(categories: string[]): 'local-fresh' | 'pan-india' {
  return categories.some((c) => ['real', 'single-rose', 'cake'].includes(c))
    ? 'local-fresh'
    : 'pan-india'
}

function inferHamperRole(categories: string[], price: number) {
  const isBase = categories.some((c) =>
    ['hamper', 'best-seller', 'real', 'chocolate', 'wedding-nikah'].includes(c),
  )
  const isAddon = !isBase || price <= 1300
  return { isHamperBase: isBase, isHamperAddon: isAddon }
}

/**
 * Upserts the canonical seed catalogue into MongoDB idempotently without
 * overwriting existing admin-edited stock counts or site settings.
 */
export async function seedDatabase() {
  if (!isDbEnabled()) {
    return { seeded: false, reason: 'MONGODB_URI not set' }
  }
  await connectToDatabase()

  await Promise.all(
    seedCategories.map((c, i) =>
      CategoryModel.updateOne(
        { slug: c.slug },
        {
          $set: { ...c, order: i },
          $setOnInsert: { active: true },
        },
        { upsert: true },
      ),
    ),
  )

  await Promise.all(
    seedProducts.map((p) => {
      const shippingType = p.shippingType ?? inferShippingType(p.categories)
      const role = inferHamperRole(p.categories, p.price)
      return ProductModel.updateOne(
        { slug: p.slug },
        {
          $set: {
            slug: p.slug,
            name: p.name,
            price: p.price,
            originalPrice: p.originalPrice,
            images: p.images,
            categories: p.categories,
            description: p.description,
            availability: p.availability,
            bestSeller: Boolean(p.bestSeller),
            active: true,
          },
          $setOnInsert: {
            inStock: p.inStock ?? true,
            stockQuantity: p.stockQuantity ?? 0,
            trackInventory: p.trackInventory ?? false,
            lowStockThreshold: 3,
            shippingType,
            isHamperBase: p.isHamperBase ?? role.isHamperBase,
            isHamperAddon: p.isHamperAddon ?? role.isHamperAddon,
            weightGrams: 500,
          },
        },
        { upsert: true },
      )
    }),
  )

  await SiteContentModel.updateOne(
    { key: 'site' },
    { $setOnInsert: { key: 'site', value: defaultSiteContent } },
    { upsert: true },
  )

  await SiteSettingsModel.updateOne(
    { key: 'default' },
    { $setOnInsert: { key: 'default', ...DEFAULT_SITE_SETTINGS } },
    { upsert: true },
  )

  await Promise.all(
    defaultHamperConfigs.map((cfg) =>
      HamperConfigModel.updateOne(
        { slug: cfg.slug },
        { $setOnInsert: cfg },
        { upsert: true },
      ),
    ),
  )

  const [categories, products] = await Promise.all([
    CategoryModel.countDocuments(),
    ProductModel.countDocuments(),
  ])

  return { seeded: true, categories, products }
}
