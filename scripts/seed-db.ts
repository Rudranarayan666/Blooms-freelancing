import dotenv from 'dotenv'
import path from 'node:path'
import { seedDatabase } from '../src/backend/database/seed/seed-service'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })
dotenv.config({ path: path.resolve(process.cwd(), '.env') })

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
