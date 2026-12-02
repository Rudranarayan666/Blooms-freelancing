import 'dotenv/config'
import { connectToDatabase } from '../src/server/database/mongodb'
import { ProductModel, CategoryModel, SiteContentModel } from '../src/server/database/models'
import {
  products as seedProducts,
  categories as seedCategories,
  defaultSiteContent,
} from '../src/server/seed/catalog-data'

async function seed() {
  try {
    await connectToDatabase()
    console.log('Connected to MongoDB.')

    for (const category of seedCategories) {
      await CategoryModel.findOneAndUpdate(
        { slug: category.slug },
        { $set: category },
        { upsert: true, new: true }
      )
    }
    console.log('Categories seeded.')

    for (const product of seedProducts) {
      await ProductModel.findOneAndUpdate(
        { slug: product.slug },
        { $set: product },
        { upsert: true, new: true }
      )
    }
    console.log('Products seeded.')

    await SiteContentModel.findOneAndUpdate(
      { key: 'site' },
      { $set: { key: 'site', value: defaultSiteContent } },
      { upsert: true, new: true }
    )
    console.log('Site content seeded.')

    console.log('Database successfully seeded!')
    process.exit(0)
  } catch (error) {
    console.error('Error seeding database:', error)
    process.exit(1)
  }
}

seed()
