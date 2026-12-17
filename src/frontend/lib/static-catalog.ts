import { defaultSiteContent } from '@/shared/config/site'
import { DEFAULT_SITE_SETTINGS, type HamperConfig, type StoreMode } from '@/shared/types/commerce'
import type { Category, Product } from '@/shared/types/catalog'
import type { SiteContent } from '@/shared/types/site'

export type PublicStaticSettings = {
  storeMode: StoreMode
  maintenanceMessage: string
  storeModeReason: string
  customHamperEnabled: boolean
  couponsEnabled: boolean
  partialPaymentEnabled: boolean
  razorpayEnabled: boolean
  showBestSellers: boolean
  showTestimonials: boolean
  localShippingFee: number
  freeShippingThresholdLocal: number
  panIndiaShippingFee: number
  freeShippingThresholdPanIndia: number
}

export type StaticCatalogSnapshot = {
  products: Product[]
  categories: Category[]
  hamperConfigs: HamperConfig[]
  siteContent: SiteContent
  settings: PublicStaticSettings
}

const DEFAULT_PUBLIC_SETTINGS: PublicStaticSettings = {
  storeMode: DEFAULT_SITE_SETTINGS.storeMode,
  maintenanceMessage: DEFAULT_SITE_SETTINGS.maintenanceMessage,
  storeModeReason: DEFAULT_SITE_SETTINGS.storeModeReason,
  customHamperEnabled: DEFAULT_SITE_SETTINGS.customHamperEnabled,
  couponsEnabled: DEFAULT_SITE_SETTINGS.couponsEnabled,
  partialPaymentEnabled: Boolean(DEFAULT_SITE_SETTINGS.partialPaymentEnabled),
  razorpayEnabled: false,
  showBestSellers: DEFAULT_SITE_SETTINGS.showBestSellers,
  showTestimonials: DEFAULT_SITE_SETTINGS.showTestimonials,
  localShippingFee: DEFAULT_SITE_SETTINGS.localShippingFee,
  freeShippingThresholdLocal: DEFAULT_SITE_SETTINGS.freeShippingThresholdLocal,
  panIndiaShippingFee: DEFAULT_SITE_SETTINGS.panIndiaShippingFee,
  freeShippingThresholdPanIndia: DEFAULT_SITE_SETTINGS.freeShippingThresholdPanIndia,
}

let cachedSnapshotPromise: Promise<StaticCatalogSnapshot> | null = null

async function fetchBuildCatalogSnapshot(): Promise<StaticCatalogSnapshot> {
  const rawBase = (
    process.env.CATALOG_BUILD_API_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    ''
  ).trim()

  if (!rawBase) {
    return {
      products: [],
      categories: [],
      hamperConfigs: [],
      siteContent: defaultSiteContent,
      settings: DEFAULT_PUBLIC_SETTINGS,
    }
  }

  const base = rawBase.replace(/\/+$/, '')
  try {
    const res = await fetch(`${base}/api/catalog/export`, {
      signal: AbortSignal.timeout(10_000),
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) {
      console.warn(`[static-catalog] catalog export returned HTTP ${res.status}; using fallback snapshot.`)
      throw new Error(`HTTP ${res.status}`)
    }
    const data = (await res.json()) as Partial<StaticCatalogSnapshot>
    return {
      products: Array.isArray(data.products) ? data.products : [],
      categories: Array.isArray(data.categories) ? data.categories : [],
      hamperConfigs: Array.isArray(data.hamperConfigs) ? data.hamperConfigs : [],
      siteContent: { ...defaultSiteContent, ...(data.siteContent ?? {}) },
      settings: { ...DEFAULT_PUBLIC_SETTINGS, ...(data.settings ?? {}) },
    }
  } catch (err) {
    console.warn(
      '[static-catalog] could not reach backend export endpoint during build; rendering clean static shell:',
      (err as Error)?.message || 'unavailable',
    )
    return {
      products: [],
      categories: [],
      hamperConfigs: [],
      siteContent: defaultSiteContent,
      settings: DEFAULT_PUBLIC_SETTINGS,
    }
  }
}

export function getStaticCatalogSnapshot(): Promise<StaticCatalogSnapshot> {
  if (!cachedSnapshotPromise) {
    cachedSnapshotPromise = fetchBuildCatalogSnapshot()
  }
  return cachedSnapshotPromise
}
