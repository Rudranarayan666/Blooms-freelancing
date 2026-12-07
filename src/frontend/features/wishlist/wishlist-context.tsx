'use client'

import {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'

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

export function WishlistProvider({ children }: { children: ReactNode }) {
  const items = useSyncExternalStore(subscribeWishlist, readWishlist, () => EMPTY_LIST)
  const [isOpen, setIsOpen] = useState(false)

  const has = useCallback(
    (slug: string) => items.some((i) => i.slug === slug),
    [items],
  )

  const toggle = useCallback((item: WishlistItem) => {
    const prev = readWishlist()
    const exists = prev.some((i) => i.slug === item.slug)
    const next = exists ? prev.filter((i) => i.slug !== item.slug) : [item, ...prev]
    writeWishlist(next)
  }, [])

  const remove = useCallback((slug: string) => {
    writeWishlist(readWishlist().filter((i) => i.slug !== slug))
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
