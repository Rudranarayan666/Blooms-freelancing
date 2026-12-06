'use client'

import {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'

export type CartItem = {
  slug: string
  name: string
  price: number
  originalPrice?: number
  image: string
  qty: number
}

type CartContextValue = {
  items: CartItem[]
  count: number
  subtotal: number
  totalSavings: number
  isOpen: boolean
  giftNote: string
  substitutionPreference: SubstitutionPreference
  setGiftNote: (note: string) => void
  setSubstitutionPreference: (pref: SubstitutionPreference) => void
  open: () => void
  close: () => void
  addItem: (item: Omit<CartItem, 'qty'>, qty?: number) => void
  removeItem: (slug: string) => void
  setQty: (slug: string, qty: number) => void
  syncPrices: (
    catalogBySlug: Record<string, { name: string; price: number; originalPrice?: number; image: string }>,
  ) => void
  clear: () => void
}

export type SubstitutionPreference = 'artist-choice' | 'confirm-whatsapp'

const CartContext = createContext<CartContextValue | null>(null)
const STORAGE_KEY = 'bloom-blossom-cart'
const NOTE_STORAGE_KEY = 'bloom-blossom-gift-note'
const SUB_STORAGE_KEY = 'bloom-blossom-sub-pref'
const CART_EVENT = 'bb-cart-change'
const EMPTY_CART: CartItem[] = []

let cachedRaw: string | null = null
let cachedItems: CartItem[] = EMPTY_CART

function readCartSnapshot(): CartItem[] {
  if (typeof window === 'undefined') return EMPTY_CART
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === cachedRaw) return cachedItems
    cachedRaw = raw
    if (!raw) {
      cachedItems = EMPTY_CART
      return cachedItems
    }
    const parsed = JSON.parse(raw)
    cachedItems = Array.isArray(parsed) ? parsed : EMPTY_CART
    return cachedItems
  } catch {
    return EMPTY_CART
  }
}

function writeCart(next: CartItem[]) {
  try {
    const raw = JSON.stringify(next)
    cachedRaw = raw
    cachedItems = next
    localStorage.setItem(STORAGE_KEY, raw)
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(new Event(CART_EVENT))
}

function subscribeCart(callback: () => void) {
  window.addEventListener('storage', callback)
  window.addEventListener(CART_EVENT, callback)
  return () => {
    window.removeEventListener('storage', callback)
    window.removeEventListener(CART_EVENT, callback)
  }
}

function readGiftNote(): string {
  if (typeof window === 'undefined') return ''
  try {
    return localStorage.getItem(NOTE_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

function readSubPref(): SubstitutionPreference {
  if (typeof window === 'undefined') return 'confirm-whatsapp'
  try {
    const val = localStorage.getItem(SUB_STORAGE_KEY)
    return val === 'artist-choice' ? 'artist-choice' : 'confirm-whatsapp'
  } catch {
    return 'confirm-whatsapp'
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const items = useSyncExternalStore(subscribeCart, readCartSnapshot, () => EMPTY_CART)
  const [isOpen, setIsOpen] = useState(false)
  const [giftNote, setGiftNoteState] = useState<string>(readGiftNote)
  const [substitutionPreference, setSubPrefState] =
    useState<SubstitutionPreference>(readSubPref)

  const setGiftNote = useCallback((note: string) => {
    setGiftNoteState(note)
    try {
      if (note) localStorage.setItem(NOTE_STORAGE_KEY, note)
      else localStorage.removeItem(NOTE_STORAGE_KEY)
    } catch {
      // ignore
    }
  }, [])

  const setSubstitutionPreference = useCallback((pref: SubstitutionPreference) => {
    setSubPrefState(pref)
    try {
      localStorage.setItem(SUB_STORAGE_KEY, pref)
    } catch {
      // ignore
    }
  }, [])

  const addItem = useCallback((item: Omit<CartItem, 'qty'>, qty = 1) => {
    const prev = readCartSnapshot()
    const existing = prev.find((i) => i.slug === item.slug)
    const next = existing
      ? prev.map((i) =>
          i.slug === item.slug
            ? {
                ...i,
                name: item.name,
                price: item.price,
                originalPrice: item.originalPrice,
                image: item.image,
                qty: i.qty + qty,
              }
            : i,
        )
      : [...prev, { ...item, qty }]
    writeCart(next)
    setIsOpen(true)
  }, [])

  const removeItem = useCallback((slug: string) => {
    const next = readCartSnapshot().filter((i) => i.slug !== slug)
    writeCart(next)
  }, [])

  const setQty = useCallback((slug: string, qty: number) => {
    const prev = readCartSnapshot()
    const bounded = Math.min(50, qty)
    const next =
      bounded <= 0
        ? prev.filter((i) => i.slug !== slug)
        : prev.map((i) => (i.slug === slug ? { ...i, qty: bounded } : i))
    writeCart(next)
  }, [])

  const syncPrices = useCallback(
    (
      catalogBySlug: Record<
        string,
        { name: string; price: number; originalPrice?: number; image: string }
      >,
    ) => {
      const prev = readCartSnapshot()
      if (!prev.length) return
      let changed = false
      const next = prev.map((item) => {
        const live = catalogBySlug[item.slug]
        if (!live) return item
        if (
          live.price !== item.price ||
          live.name !== item.name ||
          live.originalPrice !== item.originalPrice
        ) {
          changed = true
          return {
            ...item,
            name: live.name,
            price: live.price,
            originalPrice: live.originalPrice,
            image: live.image || item.image,
          }
        }
        return item
      })
      if (changed) writeCart(next)
    },
    [],
  )

  const clear = useCallback(() => {
    writeCart(EMPTY_CART)
    setGiftNote('')
  }, [setGiftNote])

  const count = items.reduce((sum, i) => sum + i.qty, 0)
  const subtotal = items.reduce((sum, i) => sum + i.qty * i.price, 0)
  const totalSavings = items.reduce((sum, i) => {
    if (i.originalPrice && i.originalPrice > i.price) {
      return sum + (i.originalPrice - i.price) * i.qty
    }
    return sum
  }, 0)

  return (
    <CartContext.Provider
      value={{
        items,
        count,
        subtotal,
        totalSavings,
        isOpen,
        giftNote,
        substitutionPreference,
        setGiftNote,
        setSubstitutionPreference,
        open: () => setIsOpen(true),
        close: () => setIsOpen(false),
        addItem,
        removeItem,
        setQty,
        syncPrices,
        clear,
      }}
    >
      {children}
    </CartContext.Provider>
  )
}

export function useCart() {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used inside CartProvider')
  return ctx
}
