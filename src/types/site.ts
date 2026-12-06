export type StudioHighlight = {
  title: string
  body: string
}

export type PolicyOverride = {
  slug: string
  title: string
  body: string
}

export type SiteContent = {
  heroHeadline: string
  heroSubtext: string
  heroImage?: string
  aboutTitle: string
  aboutBody: string
  announcement: string
  announcementEnabled?: boolean
  announcementHighlights?: string[]
  banners?: string[]
  contactPhone: string
  contactEmail: string
  contactAddress: string
  deliveryFee?: number
  freeDeliveryAbove?: number
  showFloatingWhatsApp?: boolean
  /* Extended Admin Storefront Controls */
  promiseTitle?: string
  promiseBody?: string
  promiseFooter?: string
  instagramUrl?: string
  youtubeUrl?: string
  mapsUrl?: string
  mapEmbedUrl?: string
  featuredSectionTitle?: string
  showCollections?: boolean
  showGiftDiscovery?: boolean
  trustPillars?: StudioHighlight[]
  aboutHighlights?: StudioHighlight[]
  policyOverrides?: PolicyOverride[]
}
