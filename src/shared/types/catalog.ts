export type Availability = 'in-stock' | 'made-to-order'
export type ShippingType = 'local-fresh' | 'pan-india'
export type ProductStatus = 'published' | 'draft' | 'archived'

export type DimensionsCm = {
  length: number
  breadth: number
  height: number
}

export type ProductVariant = {
  id: string
  name: string
  sku?: string
  colour?: string
  price?: number
  originalPrice?: number
  inStock?: boolean
  stockQuantity?: number
}

export type Product = {
  slug: string
  name: string
  price: number
  images: string[]
  /** Category slugs — a product can belong to several. */
  categories: string[]
  subcategories?: string[]
  tags?: string[]
  displayOrder?: number
  status?: ProductStatus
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
  variants?: ProductVariant[]
  ratingAvg?: number
  ratingCount?: number
  recentSalesCount?: number
  isFastSelling?: boolean
  createdAt?: string
  originalPrice?: number
  discountAmount?: number
  discountPercent?: number
  partialPaymentEnabled?: boolean
  minAdvancePercent?: number
  seoTitle?: string
  seoDescription?: string
}

/**
 * Privileged admin/owner projection that includes internal purchase cost.
 * Never return this type from public catalog endpoints or customer SSR props.
 */
export type AdminProduct = Product & {
  costPrice?: number
}

export type Category = {
  slug: string
  /** Full display label exactly as the client uses it (now with emojis). */
  label: string
  /** Label without emojis, for compact contexts. */
  name: string
  icon?: string
  blurb: string
  parentSlug?: string
  featured?: boolean
  showOnHomepage?: boolean
  order?: number
  active?: boolean
  seoTitle?: string
  seoDescription?: string
}
