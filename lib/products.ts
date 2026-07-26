export type Availability = 'in-stock' | 'made-to-order'

export type Product = {
  slug: string
  name: string
  price: number
  images: string[]
  /** Category slugs — a product can belong to several. */
  categories: string[]
  description: string
  productDetails?: string[]
  pleaseNote?: string
  availability: Availability
  bestSeller?: boolean
  inStock?: boolean
  stockQuantity?: number
  originalPrice?: number
  seoTitle?: string
  seoDescription?: string
}

export const products: Product[] = [
  {
    slug: 'mini-premium-girls-hamper',
    name: "Mini Premium Girl's Hamper",
    price: 1099,
    originalPrice: 1299,
    images: ['/products/girls-hamper.png', '/products/pink-bouquet.png'],
    categories: ['hamper', 'girls', 'best-seller'],
    description:
      "Mini Premium Girl's Hamper — a curated box of accessories, chocolates, and a mini blush bouquet, wrapped in premium paper with a satin ribbon. Perfect for birthdays & just-because surprises.",
    availability: 'in-stock',
    bestSeller: true,
  },
  {
    slug: 'ladies-accessories-bouquet',
    name: 'Ladies Accessories Bouquet',
    price: 1599,
    images: ['/products/girls-hamper.png', '/products/mixed-bouquet.png'],
    categories: ['girls', 'trending', 'hamper'],
    description:
      'Ladies Accessories Bouquet — handcrafted with a mix of pretty accessories arranged like blooms, wrapped in blush paper with gold ribbon. Perfect for birthdays & anniversaries.',
    availability: 'made-to-order',
  },
  {
    slug: 'chocolate-teddy-combo',
    name: 'Chocolate + Bouquet & Teddy Bear Combo',
    price: 1499,
    originalPrice: 1899,
    images: ['/products/teddy-combo.png', '/products/chocolate-bouquet.png'],
    categories: ['chocolate', 'hamper', 'best-seller'],
    description:
      'Chocolate + Bouquet & Teddy Bear Combo — a flower bouquet, assorted chocolates, and a soft teddy bear tied together, wrapped in premium paper. Perfect for anniversaries & proposals.',
    availability: 'in-stock',
    bestSeller: true,
  },
  {
    slug: 'wedding-bag-bouquet',
    name: 'Wedding Bag Bouquet',
    price: 1499,
    originalPrice: 1799,
    images: ['/products/wedding-bouquet.png', '/products/mixed-bouquet.png'],
    categories: ['wedding-nikah', 'trending'],
    description:
      "Wedding Bag Bouquet — handcrafted with fresh roses & baby's breath in an elegant carry bag, wrapped in premium paper with satin ribbon. Perfect for weddings & nikah ceremonies.",
    availability: 'made-to-order',
  },
  {
    slug: 'premium-hijab-bouquet',
    name: 'Premium Hijab Bouquet',
    price: 1299,
    images: ['/products/mixed-bouquet.png', '/products/wedding-bouquet.png'],
    categories: ['wedding-nikah', 'girls', 'trending'],
    description:
      'Premium Hijab Bouquet — a graceful arrangement of a premium hijab styled with flowers, wrapped in elegant paper. Perfect for nikah ceremonies & thoughtful gifting.',
    availability: 'made-to-order',
  },
  {
    slug: 'premium-mesh-bouquet',
    name: 'Premium Mesh Bouquet',
    price: 1199,
    images: ['/products/mixed-bouquet.png', '/products/pink-bouquet.png'],
    categories: ['artificial', 'trending'],
    description:
      'Premium Mesh Bouquet — handcrafted with artificial blooms in soft mesh wrapping and a satin ribbon. Perfect for long-lasting décor & keepsake gifting.',
    availability: 'in-stock',
  },
  {
    slug: 'blue-rose-bouquet',
    name: 'Blue Rose Bouquet',
    price: 199,
    images: ['/products/single-rose.png'],
    categories: ['single-rose', 'real', 'trending'],
    description:
      'Blue Rose Bouquet — a striking blue-tinted rose wrapped in premium black paper with a ribbon. Perfect for a unique, budget-friendly surprise.',
    availability: 'in-stock',
  },
  {
    slug: 'red-lighting-bouquet',
    name: 'Red Lighting Bouquet',
    price: 799,
    images: ['/products/red-rose-bouquet.png'],
    categories: ['real', 'best-seller', 'trending'],
    description:
      'Red Lighting Bouquet — fresh red roses arranged with soft fairy lights, wrapped in premium black paper with gold ribbon. Perfect for proposals & anniversaries.',
    availability: 'in-stock',
    bestSeller: true,
  },
  {
    slug: 'mini-premium-mens-hamper',
    name: "Mini Premium Men's Hamper",
    price: 999,
    images: ['/products/teddy-combo.png', '/products/chocolate-bouquet.png'],
    categories: ['for-mans', 'hamper'],
    description:
      "Mini Premium Men's Hamper — a smart box of chocolates and thoughtful add-ons paired with a compact bouquet. Perfect for the men in your life on birthdays & anniversaries.",
    availability: 'in-stock',
  },
  {
    slug: 'premium-chocolate-bouquet',
    name: 'Premium Chocolate Bouquet',
    price: 1299,
    images: ['/products/chocolate-bouquet.png', '/products/teddy-combo.png'],
    categories: ['chocolate', 'best-seller'],
    description:
      'Premium Chocolate Bouquet — handcrafted with assorted premium chocolates arranged like flowers, wrapped in premium black paper with gold ribbon. Perfect for celebrations & sweet surprises.',
    availability: 'in-stock',
    bestSeller: true,
  },
  {
    slug: 'double-shade-bouquet',
    name: 'Double Shade Bouquet',
    price: 899,
    images: ['/products/pink-bouquet.png', '/products/red-rose-bouquet.png'],
    categories: ['real', 'trending'],
    description:
      "Double Shade Bouquet — fresh roses in two blended shades with baby's breath, wrapped in premium paper with satin ribbon. Perfect for anniversaries & birthdays.",
    availability: 'in-stock',
  },
  {
    slug: 'classic-red-rose-bouquet',
    name: 'Classic Red Rose Bouquet',
    price: 899,
    images: ['/products/red-rose-bouquet.png'],
    categories: ['real', 'best-seller', 'single-rose'],
    description:
      "Classic Red Rose Bouquet — a dozen fresh red roses & baby's breath, wrapped in premium black paper with satin ribbon. Perfect for anniversaries & proposals.",
    availability: 'in-stock',
    bestSeller: true,
  },
  {
    slug: 'blush-pink-bouquet',
    name: 'Blush Pink Bouquet',
    price: 749,
    images: ['/products/pink-bouquet.png'],
    categories: ['real', 'girls', 'trending'],
    description:
      'Blush Pink Bouquet — soft pink roses wrapped in blush paper with a satin ribbon. Perfect for birthdays & gentle, romantic gestures.',
    availability: 'in-stock',
  },
  {
    slug: 'money-bouquet-special',
    name: 'Money Bouquet Special',
    price: 1499,
    images: ['/products/money-bouquet.png'],
    categories: ['money-bouquet', 'trending', 'best-seller'],
    description:
      'Money Bouquet Special — crisp currency notes folded into blooms with greenery, wrapped elegantly. Perfect for graduations, weddings & milestone celebrations.',
    availability: 'made-to-order',
  },
  {
    slug: 'crochet-flower-bouquet',
    name: 'Crochet Flower Bouquet',
    price: 999,
    images: ['/products/mixed-bouquet.png'],
    categories: ['crochet', 'artificial', 'girls'],
    description:
      'Crochet Flower Bouquet — hand-knitted crochet flowers that never wilt, wrapped with a ribbon. Perfect as a lasting keepsake for someone special.',
    availability: 'made-to-order',
  },
  {
    slug: 'single-red-rose',
    name: 'Single Red Rose',
    price: 149,
    images: ['/products/single-rose.png'],
    categories: ['single-rose', 'real'],
    description:
      'Single Red Rose — one perfect red rose wrapped in black paper with a gold ribbon. Perfect for a simple, heartfelt gesture.',
    availability: 'in-stock',
  },
  {
    slug: 'nikah-white-bouquet',
    name: 'Nikah White Bouquet',
    price: 1399,
    images: ['/products/wedding-bouquet.png'],
    categories: ['wedding-nikah', 'best-seller'],
    description:
      "Nikah White Bouquet — pristine white roses & baby's breath tied with white satin ribbon. Perfect for nikah ceremonies & elegant weddings.",
    availability: 'made-to-order',
    bestSeller: true,
  },
  {
    slug: 'celebration-cake-combo',
    name: 'Celebration Cake & Bouquet Combo',
    price: 1299,
    images: ['/products/teddy-combo.png', '/products/pink-bouquet.png'],
    categories: ['cake', 'hamper', 'trending'],
    description:
      'Celebration Cake & Bouquet Combo — a freshly paired cake with a matching bouquet, wrapped for gifting. Perfect for birthdays & anniversaries.',
    availability: 'made-to-order',
  },
]

const bySlug = new Map(products.map((p) => [p.slug, p]))
export const getProduct = (slug: string) => bySlug.get(slug)

export const getProductsByCategory = (categorySlug: string) =>
  products.filter((p) => p.categories.includes(categorySlug))

export const getBestSellers = () => products.filter((p) => p.bestSeller)

export function getRelatedProducts(product: Product, limit = 4) {
  const primary = product.categories[0]
  return products
    .filter((p) => p.slug !== product.slug && p.categories.includes(primary))
    .slice(0, limit)
}

export const formatPrice = (price: number) => `₹${price.toLocaleString('en-IN')}`
