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
  active?: boolean
  originalPrice?: number
  seoTitle?: string
  seoDescription?: string
}

export type Category = {
  slug: string
  /** Full display label exactly as the client uses it (now with emojis). */
  label: string
  /** Label without emojis, for compact contexts. */
  name: string
  icon?: string
  blurb: string
  order?: number
  seoTitle?: string
  seoDescription?: string
}

export type ReviewStatus = 'pending' | 'approved' | 'rejected'

export type ProductReview = {
  id: string
  productSlug: string
  customerName: string
  rating: number
  title: string
  comment: string
  imageUrl?: string
  verifiedPurchase: boolean
  status: ReviewStatus
  createdAt: string
}
