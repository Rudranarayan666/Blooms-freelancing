import 'dotenv/config'
import { connectToDatabase } from '../src/server/database/mongodb'
import { ProductModel, CategoryModel, SiteContentModel } from '../src/server/database/models'
import { products as seedProducts } from '../lib/products'
import { categories as seedCategories } from '../lib/categories'

const defaultSiteContent = {
  heroHeadline: 'Handmade bouquets & gifts, crafted with love',
  heroSubtext: 'Fresh flowers, chocolate bouquets, hampers and more — handcrafted in Mumbra Kausa and delivered with care.',
  aboutTitle: 'Crafted with patience, delivered with love',
  aboutBody: 'Bloom Blossom began as a small home boutique in Mumbra Kausa with a simple belief: every gift should feel personal. Today we handcraft bouquets, hampers, and keepsakes for birthdays, weddings, and every little celebration in between.',
  announcement: 'Free delivery on orders above ₹999 in Mumbra & Kausa',
  announcementEnabled: true,
  banners: [],
  contactPhone: '7208912982',
  contactEmail: 'bloomblossom.customercare@gmail.com',
  contactAddress: 'Bloom Blossom, Halima Apt, 104, Near Gazi Tower, Kismat Colony, Mumbra Kausa, Thane – 400612',
}


async function seed() {
  try {
    await connectToDatabase()
    console.log('Connected to MongoDB.')

    // Insert categories
    for (const category of seedCategories) {
      await CategoryModel.findOneAndUpdate(
        { slug: category.slug },
        { $set: category },
        { upsert: true, new: true }
      )
    }
    console.log('Categories seeded.')

    // Insert products
    for (const product of seedProducts) {
      await ProductModel.findOneAndUpdate(
        { slug: product.slug },
        { $set: product },
        { upsert: true, new: true }
      )
    }
    console.log('Products seeded.')

    // Insert site content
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
