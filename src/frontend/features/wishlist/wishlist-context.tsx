'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { apiFetch } from '@/frontend/lib/api-client'

export type WishlistItem = {
  slug: string
  name: string
  price: number
  originalPrice?: number
  image: string
}

type WishlistContextValue = {
  items: WishlistItem[]
  count: number
  isOpen: boolean
  open: () => void
  close: () => void
  has: (slug: string) => boolean
  toggle: (item: WishlistItem) => void
  remove: (slug: string) => void
}

const WishlistContext = createContext<WishlistContextValue | null>(null)
const STORAGE_KEY = 'bloom-blossom-wishlist'
const WISHLIST_EVENT = 'bb-wishlist-change'
const EMPTY_LIST: WishlistItem[] = []

let cachedRaw: string | null = null
let cachedItems: WishlistItem[] = EMPTY_LIST
let hasServerWishlistSession: boolean | null = null

function readWishlist(): WishlistItem[] {
  if (typeof window === 'undefined') return EMPTY_LIST
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === cachedRaw) return cachedItems
    cachedRaw = raw
    if (!raw) {
      cachedItems = EMPTY_LIST
      return cachedItems
    }
    const parsed = JSON.parse(raw)
    cachedItems = Array.isArray(parsed) ? parsed : EMPTY_LIST
    return cachedItems
  } catch {
    return EMPTY_LIST
  }
}

function writeWishlist(next: WishlistItem[]) {
  try {
    const raw = JSON.stringify(next)
    cachedRaw = raw
    cachedItems = next
    localStorage.setItem(STORAGE_KEY, raw)
  } catch {
    // ignore quota errors
  }
  window.dispatchEvent(new Event(WISHLIST_EVENT))
}

function subscribeWishlist(cb: () => void) {
  window.addEventListener('storage', cb)
  window.addEventListener(WISHLIST_EVENT, cb)
  return () => {
    window.removeEventListener('storage', cb)
    window.removeEventListener(WISHLIST_EVENT, cb)
  }
}

function syncWishlistToServer(items: WishlistItem[]) {
  if (hasServerWishlistSession === false) return
  void apiFetch('/api/wishlist', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slugs: items.map((i) => i.slug) }),
  })
    .then((res) => {
      if (res.status === 401) hasServerWishlistSession = false
      else if (res.ok) hasServerWishlistSession = true
    })
    .catch(() => {})
}

export function WishlistProvider({ children }: { children: ReactNode }) {
  const items = useSyncExternalStore(subscribeWishlist, readWishlist, () => EMPTY_LIST)
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    let active = true
    const syncRemote = async () => {
      try {
        const res = await apiFetch('/api/wishlist')
        if (res.status === 401) {
          hasServerWishlistSession = false
          return
        }
        if (!active || !res.ok) return
        hasServerWishlistSession = true
        const payload = (await res.json()) as {
          ok?: boolean
          wishlist?: {
            slugs?: string[]
            products?: Array<{
              slug: string
              name: string
              price: number
              originalPrice?: number
              images?: string[]
            }>
          }
        }
        const products = payload?.wishlist?.products ?? []
        const serverItems: WishlistItem[] = products.map((p) => ({
          slug: p.slug,
          name: p.name,
          price: p.price,
          originalPrice: p.originalPrice,
          image: p.images?.[0] || '',
        }))
        const local = readWishlist()
        if (local.length === 0 && serverItems.length > 0) {
          writeWishlist(serverItems)
        } else if (local.length > 0) {
          const seen = new Set(local.map((i) => i.slug))
          const serverSlugs = new Set(serverItems.map((i) => i.slug))
          const merged = [...local, ...serverItems.filter((i) => !seen.has(i.slug))]
          if (merged.length !== local.length) {
            writeWishlist(merged)
          }
          if (merged.some((i) => !serverSlugs.has(i.slug))) {
            syncWishlistToServer(merged)
          }
        }
      } catch {
        // Ignore silent sync failures for unauthenticated/offline sessions
      }
    }
    const handleClear = () => {
      hasServerWishlistSession = false
      cachedRaw = null
      cachedItems = EMPTY_LIST
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        // ignore
      }
      window.dispatchEvent(new Event(WISHLIST_EVENT))
    }
    const handleAuthChange = () => {
      hasServerWishlistSession = null
      void syncRemote()
    }
    void syncRemote()
    window.addEventListener('bb-auth-change', handleAuthChange)
    window.addEventListener('bb-auth-clear', handleClear)
    return () => {
      active = false
      window.removeEventListener('bb-auth-change', handleAuthChange)
      window.removeEventListener('bb-auth-clear', handleClear)
    }
  }, [])

  const has = useCallback(
    (slug: string) => items.some((i) => i.slug === slug),
    [items],
  )

  const toggle = useCallback((item: WishlistItem) => {
    const prev = readWishlist()
    const exists = prev.some((i) => i.slug === item.slug)
    const next = exists ? prev.filter((i) => i.slug !== item.slug) : [item, ...prev]
    writeWishlist(next)
    syncWishlistToServer(next)
  }, [])

  const remove = useCallback((slug: string) => {
    const next = readWishlist().filter((i) => i.slug !== slug)
    writeWishlist(next)
    syncWishlistToServer(next)
  }, [])

  return (
    <WishlistContext.Provider
      value={{
        items,
        count: items.length,
        isOpen,
        open: () => setIsOpen(true),
        close: () => setIsOpen(false),
        has,
        toggle,
        remove,
      }}
    >
      {children}
    </WishlistContext.Provider>
  )
}

export function useWishlist() {
  const ctx = useContext(WishlistContext)
  if (!ctx) throw new Error('useWishlist must be used inside WishlistProvider')
  return ctx
}
