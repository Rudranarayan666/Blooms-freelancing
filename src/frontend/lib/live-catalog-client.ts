'use client'

import { useEffect, useState } from 'react'
import { apiFetch } from '@/frontend/lib/api-client'
import type { StaticCatalogSnapshot } from '@/frontend/lib/static-catalog'

const CACHE_TTL_MS = 180_000
const SESSION_CACHE_KEY = 'bb_live_catalog_v1'

let cachedSnapshot: StaticCatalogSnapshot | null = null
let cachedAt = 0
let inflightPromise: Promise<StaticCatalogSnapshot | null> | null = null

function readSessionCache(): StaticCatalogSnapshot | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(SESSION_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { ts?: number; data?: StaticCatalogSnapshot } | null
    if (!parsed?.ts || !parsed.data || Date.now() - parsed.ts > CACHE_TTL_MS) {
      return null
    }
    return parsed.data
  } catch {
    return null
  }
}

function writeSessionCache(data: StaticCatalogSnapshot) {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(
      SESSION_CACHE_KEY,
      JSON.stringify({ ts: Date.now(), data }),
    )
  } catch {
    // ignore quota errors
  }
}

export async function fetchLiveCatalogSnapshot(
  force = false,
): Promise<StaticCatalogSnapshot | null> {
  const now = Date.now()
  if (!force && cachedSnapshot && now - cachedAt < CACHE_TTL_MS) {
    return cachedSnapshot
  }
  if (!force) {
    const stored = readSessionCache()
    if (stored) {
      cachedSnapshot = stored
      cachedAt = now
      return stored
    }
  }
  if (!force && inflightPromise) {
    return inflightPromise
  }

  inflightPromise = (async () => {
    try {
      const res = await apiFetch('/api/catalog/export', {
        headers: { Accept: 'application/json' },
      })
      if (!res.ok) return null
      const data = (await res.json()) as Partial<StaticCatalogSnapshot>
      if (!Array.isArray(data.products) && !Array.isArray(data.categories)) {
        return null
      }
      const next: StaticCatalogSnapshot = {
        products: Array.isArray(data.products) ? data.products : [],
        categories: Array.isArray(data.categories) ? data.categories : [],
        hamperConfigs: Array.isArray(data.hamperConfigs) ? data.hamperConfigs : [],
        siteContent: data.siteContent as StaticCatalogSnapshot['siteContent'],
        settings: data.settings as StaticCatalogSnapshot['settings'],
      }
      cachedSnapshot = next
      cachedAt = Date.now()
      writeSessionCache(next)
      return next
    } catch {
      return null
    } finally {
      inflightPromise = null
    }
  })()

  return inflightPromise
}

export function clearLiveCatalogCache() {
  cachedSnapshot = null
  cachedAt = 0
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(SESSION_CACHE_KEY)
    } catch {
      // ignore storage errors
    }
  }
}

export function useLiveCatalogData<
  T extends Pick<StaticCatalogSnapshot, 'products' | 'categories'>,
>(initial: T): { products: T['products']; categories: T['categories']; loaded: boolean } {
  const [products, setProducts] = useState(initial.products)
  const [categories, setCategories] = useState(initial.categories)
  const [loaded, setLoaded] = useState(initial.products.length > 0)

  useEffect(() => {
    let active = true
    void fetchLiveCatalogSnapshot().then((live) => {
      if (!active || !live) return
      if (live.products.length > 0 || initial.products.length === 0) {
        setProducts(live.products)
      }
      if (live.categories.length > 0 || initial.categories.length === 0) {
        setCategories(live.categories)
      }
      setLoaded(true)
    })
    return () => {
      active = false
    }
  }, [initial.products.length, initial.categories.length])

  return { products, categories, loaded }
}

export function useLiveHamperSnapshot(initial: {
  products: StaticCatalogSnapshot['products']
  configs: StaticCatalogSnapshot['hamperConfigs']
  customHamperEnabled: boolean
  studioPhone?: string
}) {
  const [products, setProducts] = useState(initial.products)
  const [configs, setConfigs] = useState(initial.configs)
  const [customHamperEnabled, setCustomHamperEnabled] = useState(initial.customHamperEnabled)
  const [studioPhone, setStudioPhone] = useState(initial.studioPhone)
  const [loading, setLoading] = useState(initial.products.length === 0)

  useEffect(() => {
    let active = true
    void fetchLiveCatalogSnapshot()
      .then((live) => {
        if (!active || !live) return
        if (live.products.length > 0 || initial.products.length === 0) {
          setProducts(live.products)
        }
        setConfigs(live.hamperConfigs)
        if (live.settings && typeof live.settings.customHamperEnabled === 'boolean') {
          setCustomHamperEnabled(live.settings.customHamperEnabled)
        }
        if (live.siteContent?.contactPhone) {
          setStudioPhone(live.siteContent.contactPhone)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [initial.products.length])

  return { products, configs, customHamperEnabled, studioPhone, loading }
}
