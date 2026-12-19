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

import type { CartSyncItem } from '@/shared/types/commerce'
import { apiFetch } from '@/frontend/lib/api-client'

export type CartAddonEntry = {
  slug: string
  qty: number
  name?: string
  price?: number
}

export type CartPersonalisation = {
  giftNote?: string
  recipientName?: string
  senderName?: string
}

export type CartItem = {
  lineId?: string
  slug: string
  name: string
  price: number
  originalPrice?: number
  image: string
  qty: number
  itemType?: 'standard' | 'custom-hamper'
  hamperConfigSlug?: string
  addonSlugs?: CartAddonEntry[]
  packagingFee?: number
  bundleDiscount?: number
  personalisation?: CartPersonalisation
  substitutionPreference?: SubstitutionPreference
}

export function getCartLineId(item: Pick<CartItem, 'lineId' | 'slug'>): string {
  return item.lineId || item.slug
}

export function buildCustomHamperLineId(params: {
  baseSlug: string
  hamperConfigSlug?: string
  addonSlugs?: Array<{ slug: string; qty: number }>
  personalisation?: CartPersonalisation
  substitutionPreference?: SubstitutionPreference
}): string {
  const addonsKey = [...(params.addonSlugs ?? [])]
    .sort((a, b) => a.slug.localeCompare(b.slug))
    .map((a) => `${a.slug}x${a.qty}`)
    .join(',')
  const noteKey = [
    params.personalisation?.recipientName?.trim() ?? '',
    params.personalisation?.senderName?.trim() ?? '',
    params.personalisation?.giftNote?.trim() ?? '',
  ].join('|')
  return `hamper:${params.hamperConfigSlug || 'default'}:${params.baseSlug}:${addonsKey}:${params.substitutionPreference || 'confirm-whatsapp'}:${noteKey}`
}

export function toCartSyncItems(items: CartItem[]): CartSyncItem[] {
  return items.map((i) => ({
    slug: i.slug,
    qty: Math.min(50, Math.max(1, i.qty)),
    ...(i.itemType === 'custom-hamper' ? { itemType: 'custom-hamper' as const } : {}),
    ...(i.hamperConfigSlug ? { hamperConfigSlug: i.hamperConfigSlug } : {}),
    ...(i.addonSlugs?.length
      ? { addonSlugs: i.addonSlugs.map((a) => ({ slug: a.slug, qty: a.qty })) }
      : {}),
    ...(i.personalisation ? { personalisation: i.personalisation } : {}),
    ...(i.substitutionPreference ? { substitutionPreference: i.substitutionPreference } : {}),
  }))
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
let hasServerCartSession: boolean | null = null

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

function syncCartToServer(
  items: CartItem[],
  giftNote: string,
  substitutionPreference: SubstitutionPreference,
) {
  if (hasServerCartSession === false) return
  void apiFetch('/api/cart', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      items: toCartSyncItems(items),
      giftNote,
      substitutionPreference,
    }),
  })
    .then((res) => {
      if (res.status === 401) hasServerCartSession = false
      else if (res.ok) hasServerCartSession = true
    })
    .catch(() => {})
}

export function CartProvider({ children }: { children: ReactNode }) {
  const items = useSyncExternalStore(subscribeCart, readCartSnapshot, () => EMPTY_CART)
  const [isOpen, setIsOpen] = useState(false)
  const [giftNote, setGiftNoteState] = useState<string>('')
  const [substitutionPreference, setSubPrefState] =
    useState<SubstitutionPreference>('confirm-whatsapp')

  useEffect(() => {
    const savedNote = readGiftNote()
    const savedSub = readSubPref()
    queueMicrotask(() => {
      if (savedNote) setGiftNoteState(savedNote)
      if (savedSub !== 'confirm-whatsapp') setSubPrefState(savedSub)
    })
  }, [])

  useEffect(() => {
    let active = true
    const syncRemote = async () => {
      try {
        const res = await apiFetch('/api/cart')
        if (res.status === 401) {
          hasServerCartSession = false
          return
        }
        if (!active || !res.ok) return
        hasServerCartSession = true
        const payload = (await res.json()) as {
          ok?: boolean
          cart?: {
            items?: CartSyncItem[]
            giftNote?: string
            substitutionPreference?: SubstitutionPreference
            hydrated?: Array<{
              slug: string
              name: string
              price: number
              originalPrice?: number
              images?: string[]
            }>
          }
        }
        const remote = payload?.cart
        if (!remote) return
        const bySlug = new Map((remote.hydrated ?? []).map((p) => [p.slug, p]))
        const serverItems: CartItem[] = (remote.items ?? [])
          .map((entry): CartItem | null => {
            const p = bySlug.get(entry.slug)
            if (!p) return null
            if (entry.itemType === 'custom-hamper') {
              const hydratedAddons: CartAddonEntry[] = (entry.addonSlugs ?? []).map((a) => {
                const addonProd = bySlug.get(a.slug)
                return {
                  slug: a.slug,
                  qty: a.qty,
                  name: addonProd?.name ?? a.slug,
                  price: addonProd?.price ?? 0,
                }
              })
              const addonsTotal = hydratedAddons.reduce(
                (sum, a) => sum + (a.price ?? 0) * a.qty,
                0,
              )
              return {
                lineId: buildCustomHamperLineId({
                  baseSlug: p.slug,
                  hamperConfigSlug: entry.hamperConfigSlug,
                  addonSlugs: entry.addonSlugs,
                  personalisation: entry.personalisation,
                  substitutionPreference: entry.substitutionPreference,
                }),
                slug: p.slug,
                name: `${p.name} (Custom Hamper)`,
                price: p.price + addonsTotal,
                image: p.images?.[0] || '',
                qty: entry.qty,
                itemType: 'custom-hamper',
                ...(entry.hamperConfigSlug ? { hamperConfigSlug: entry.hamperConfigSlug } : {}),
                addonSlugs: hydratedAddons,
                ...(entry.personalisation ? { personalisation: entry.personalisation } : {}),
                ...(entry.substitutionPreference
                  ? { substitutionPreference: entry.substitutionPreference }
                  : {}),
              }
            }
            return {
              slug: p.slug,
              name: p.name,
              price: p.price,
              ...(p.originalPrice !== undefined ? { originalPrice: p.originalPrice } : {}),
              image: p.images?.[0] || '',
              qty: entry.qty,
            }
          })
          .filter((entry): entry is CartItem => entry !== null)

        const local = readCartSnapshot()
        if (local.length === 0 && serverItems.length > 0) {
          writeCart(serverItems)
        } else if (local.length > 0 && serverItems.length === 0) {
          syncCartToServer(local, readGiftNote(), readSubPref())
        } else if (local.length > 0 && serverItems.length > 0) {
          const seenKeys = new Set(local.map((it) => it.lineId || it.slug))
          const additions = serverItems.filter((it) => !seenKeys.has(it.lineId || it.slug))
          if (additions.length > 0) {
            const merged = [...local, ...additions]
            writeCart(merged)
            syncCartToServer(merged, readGiftNote(), readSubPref())
          }
        }

        if (remote.giftNote && !readGiftNote()) {
          setGiftNoteState(remote.giftNote)
          try {
            localStorage.setItem(NOTE_STORAGE_KEY, remote.giftNote)
          } catch {
            // ignore
          }
        }
        if (
          remote.substitutionPreference &&
          remote.substitutionPreference !== readSubPref() &&
          typeof window !== 'undefined' &&
          !localStorage.getItem(SUB_STORAGE_KEY)
        ) {
          setSubPrefState(remote.substitutionPreference)
          try {
            localStorage.setItem(SUB_STORAGE_KEY, remote.substitutionPreference)
          } catch {
            // ignore
          }
        }
      } catch {
        // Ignore silent sync failures for unauthenticated/offline sessions
      }
    }
    const handleClear = () => {
      hasServerCartSession = false
      writeCart(EMPTY_CART)
      setGiftNoteState('')
      try {
        localStorage.removeItem(NOTE_STORAGE_KEY)
        localStorage.removeItem(SUB_STORAGE_KEY)
      } catch {
        // ignore
      }
    }
    const handleAuthChange = () => {
      hasServerCartSession = null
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

  const setGiftNote = useCallback((note: string) => {
    setGiftNoteState(note)
    try {
      if (note) localStorage.setItem(NOTE_STORAGE_KEY, note)
      else localStorage.removeItem(NOTE_STORAGE_KEY)
    } catch {
      // ignore
    }
    syncCartToServer(readCartSnapshot(), note, readSubPref())
  }, [])

  const setSubstitutionPreference = useCallback((pref: SubstitutionPreference) => {
    setSubPrefState(pref)
    try {
      localStorage.setItem(SUB_STORAGE_KEY, pref)
    } catch {
      // ignore
    }
    syncCartToServer(readCartSnapshot(), readGiftNote(), pref)
  }, [])

  const addItem = useCallback((item: Omit<CartItem, 'qty'>, qty = 1) => {
    const prev = readCartSnapshot()
    const targetId = getCartLineId(item)
    const existing = prev.find((i) => getCartLineId(i) === targetId)
    const next = existing
      ? prev.map((i) =>
          getCartLineId(i) === targetId
            ? {
                ...i,
                ...item,
                qty: Math.min(50, i.qty + qty),
              }
            : i,
        )
      : [...prev, { ...item, qty: Math.min(50, Math.max(1, qty)) }]
    writeCart(next)
    syncCartToServer(next, readGiftNote(), readSubPref())
    setIsOpen(true)
  }, [])

  const removeItem = useCallback((idOrSlug: string) => {
    const next = readCartSnapshot().filter((i) => getCartLineId(i) !== idOrSlug)
    writeCart(next)
    syncCartToServer(next, readGiftNote(), readSubPref())
  }, [])

  const setQty = useCallback((idOrSlug: string, qty: number) => {
    const prev = readCartSnapshot()
    const bounded = Math.min(50, qty)
    const next =
      bounded <= 0
        ? prev.filter((i) => getCartLineId(i) !== idOrSlug)
        : prev.map((i) => (getCartLineId(i) === idOrSlug ? { ...i, qty: bounded } : i))
    writeCart(next)
    syncCartToServer(next, readGiftNote(), readSubPref())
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
        if (item.itemType === 'custom-hamper') return item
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
    setGiftNoteState('')
    try {
      localStorage.removeItem(NOTE_STORAGE_KEY)
    } catch {
      // ignore
    }
    void apiFetch('/api/cart', { method: 'DELETE' }).catch(() => {})
  }, [])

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
