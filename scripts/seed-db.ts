import 'dotenv/config'
import { seedDatabase } from '../src/backend/database/seed/seed-service'

async function main() {
  try {
    const result = await seedDatabase()
    if (!result.seeded) {
      console.error(`Seed skipped: ${result.reason}`)
      process.exit(1)
    }
    console.log(`Database seeded cleanly: ${result.categories} categories, ${result.products} products.`)
    process.exit(0)
  } catch (error) {
    console.error('Error seeding database:', error)
    process.exit(1)
  }
}

main()
