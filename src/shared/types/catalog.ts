export type Availability = 'in-stock' | 'made-to-order'
export type ShippingType = 'local-fresh' | 'pan-india'

export type DimensionsCm = {
  length: number
  breadth: number
  height: number
}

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
  active?: boolean
  stockQuantity?: number
  trackInventory?: boolean
  lowStockThreshold?: number
  sku?: string
  shippingType?: ShippingType
  isHamperBase?: boolean
  isHamperAddon?: boolean
  weightGrams?: number
  dimensionsCm?: DimensionsCm
  ratingAvg?: number
  ratingCount?: number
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
  active?: boolean
  seoTitle?: string
  seoDescription?: string
}
