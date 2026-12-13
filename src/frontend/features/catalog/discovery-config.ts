import type { Product } from '@/shared/types/catalog'

export type OccasionId = 'birthday' | 'anniversary' | 'wedding' | 'celebration' | 'just-because'
export type RecipientId = 'her' | 'him' | 'couple' | 'anyone'
export type BudgetId = 'under-899' | '900-1499' | '1500-plus' | 'any'

export const OCCASIONS: {
  id: OccasionId
  label: string
  subtitle: string
  categorySlugs: string[]
}[] = [
  {
    id: 'birthday',
    label: 'Birthday',
    subtitle: 'Chocolates, banners & vibrant hampers',
    categorySlugs: ['cake', 'hamper', 'chocolate', 'trending', 'girls', 'personalised-party-banners', 'bangles-jhumka'],
  },
  {
    id: 'anniversary',
    label: 'Anniversary & Romance',
    subtitle: 'Roses, chocolate bouquets & keepsakes',
    categorySlugs: ['real', 'chocolate', 'valentine-s-special', 'single-rose', 'best-seller', 'bangles-jhumka', 'mini-bouquet-keychain'],
  },
  {
    id: 'wedding',
    label: 'Wedding & Nikah',
    subtitle: 'Ivory bouquets, bangles hampers & keepsakes',
    categorySlugs: ['wedding-nikah', 'money-bouquet', 'artificial', 'bangles-jhumka'],
  },
  {
    id: 'celebration',
    label: 'Congratulations & Thank You',
    subtitle: 'Curated boxes & signature rose wraps',
    categorySlugs: ['best-seller', 'hamper', 'money-bouquet', 'for-mans', 'bangles-jhumka'],
  },
  {
    id: 'just-because',
    label: 'Just Because',
    subtitle: 'Single roses, mini bouquets & keepsakes',
    categorySlugs: ['single-rose', 'crochet', 'girls', 'trending', 'mini-bouquet-keychain'],
  },
]

export const RECIPIENTS: {
  id: RecipientId
  label: string
  categorySlugs: string[]
}[] = [
  { id: 'her', label: 'For Her', categorySlugs: ['girls', 'hamper', 'real', 'crochet', 'single-rose', 'bangles-jhumka', 'mini-bouquet-keychain'] },
  { id: 'him', label: 'For Him', categorySlugs: ['for-mans', 'chocolate', 'money-bouquet', 'cake'] },
  { id: 'couple', label: 'Couples & Weddings', categorySlugs: ['wedding-nikah', 'money-bouquet', 'hamper', 'bangles-jhumka'] },
  { id: 'anyone', label: 'Anyone Special', categorySlugs: [] },
]

export const BUDGETS: {
  id: BudgetId
  label: string
  min: number
  max: number
}[] = [
  { id: 'under-899', label: 'Under ₹899', min: 0, max: 899 },
  { id: '900-1499', label: '₹900 – ₹1,499', min: 900, max: 1499 },
  { id: '1500-plus', label: '₹1,500 & Above', min: 1500, max: Infinity },
  { id: 'any', label: 'Any Budget', min: 0, max: Infinity },
]

export function matchesBudget(price: number, budgetId: BudgetId): boolean {
  const b = BUDGETS.find((item) => item.id === budgetId)
  if (!b) return true
  return price >= b.min && price <= b.max
}

export function rankGiftMatches(
  products: Product[],
  occasion: OccasionId,
  recipient: RecipientId,
  budget: BudgetId,
): Product[] {
  const occ = OCCASIONS.find((o) => o.id === occasion)
  const rec = RECIPIENTS.find((r) => r.id === recipient)
  const occSlugs = occ?.categorySlugs ?? []
  const recSlugs = rec?.categorySlugs ?? []

  return products
    .filter((p) => p.inStock !== false)
    .map((product) => {
      const occScore = product.categories.filter((c) => occSlugs.includes(c)).length * 3
      const recScore =
        recSlugs.length === 0
          ? 1
          : product.categories.filter((c) => recSlugs.includes(c)).length * 2
      const budgetMatch = matchesBudget(product.price, budget)
      const budgetScore = budgetMatch ? 4 : -3
      const bestBonus = product.bestSeller ? 1 : 0
      return {
        product,
        score: occScore + recScore + budgetScore + bestBonus,
        exactBudget: budgetMatch,
      }
    })
    .filter((entry) => entry.score > 0 && (budget === 'any' || entry.exactBudget))
    .sort((a, b) => b.score - a.score || a.product.price - b.product.price)
    .map((entry) => entry.product)
}
