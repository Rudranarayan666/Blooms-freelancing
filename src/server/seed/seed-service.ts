import 'server-only'
import { connectToDatabase } from '@/server/database/mongodb'
import { CategoryModel, ProductModel } from '@/server/database/models'
import { isDbEnabled } from '@/lib/config'
import { products as seedProducts } from '@/lib/products'
import { categories as seedCategories } from '@/lib/categories'

/**
 * Upserts the bundled seed catalogue into MongoDB. Safe to run multiple times —
 * it updates existing docs by slug rather than creating duplicates.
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
        { $set: { ...c, order: i } },
        { upsert: true },
      ),
    ),
  )

  await Promise.all(
    seedProducts.map((p) =>
      ProductModel.updateOne(
        { slug: p.slug },
        { $set: { ...p, active: true } },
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
