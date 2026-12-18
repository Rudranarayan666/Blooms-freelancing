'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { apiFetch } from '@/frontend/lib/api-client'
import { CheckoutClient } from '@/frontend/features/checkout/components/checkout-client'
import type { CustomerSession } from '@/shared/types/auth'
import type { SavedAddress, StoreMode } from '@/shared/types/commerce'

type LiveCatalogMap = Record<string, { price: number; inStock: boolean; stockQuantity: number }>

export function CheckoutHydrator({
  initialDeliveryFee,
  initialFreeDeliveryAbove,
  initialCouponsEnabled,
  initialRazorpayEnabled,
  initialStoreMode,
  initialStoreModeReason,
  initialPartialPaymentEnabled,
  initialLiveCatalog,
}: {
  initialDeliveryFee: number
  initialFreeDeliveryAbove: number
  initialCouponsEnabled: boolean
  initialRazorpayEnabled: boolean
  initialStoreMode: StoreMode
  initialStoreModeReason: string
  initialPartialPaymentEnabled: boolean
  initialLiveCatalog: LiveCatalogMap
}) {
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<CustomerSession | null>(null)
  const [savedName, setSavedName] = useState('')
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([])
  const [deliveryFee, setDeliveryFee] = useState(initialDeliveryFee)
  const [freeDeliveryAbove, setFreeDeliveryAbove] = useState(initialFreeDeliveryAbove)
  const [couponsEnabled, setCouponsEnabled] = useState(initialCouponsEnabled)
  const [razorpayEnabled, setRazorpayEnabled] = useState(initialRazorpayEnabled)
  const [storeMode, setStoreMode] = useState<StoreMode>(initialStoreMode)
  const [storeModeReason, setStoreModeReason] = useState(initialStoreModeReason)
  const [partialPaymentEnabled, setPartialPaymentEnabled] = useState(initialPartialPaymentEnabled)
  const [liveCatalog, setLiveCatalog] = useState<LiveCatalogMap>(initialLiveCatalog)
  const inFlightRef = useRef<Promise<void> | null>(null)

  const loadCheckoutState = useCallback(async () => {
    if (inFlightRef.current) return inFlightRef.current
    const job = (async () => {
      try {
        const [overviewRes, configRes] = await Promise.all([
          apiFetch('/api/account/overview'),
          apiFetch('/api/store-config').catch(() => null),
        ])

        if (overviewRes.ok) {
          const overview = (await overviewRes.json().catch(() => null)) as {
            authenticated?: boolean
            session?: CustomerSession | null
            profile?: { name?: string; addresses?: SavedAddress[] } | null
          } | null
          if (overview?.authenticated && overview.session) {
            setSession(overview.session)
            setSavedName(overview.profile?.name || overview.session.name || '')
            setSavedAddresses(Array.isArray(overview.profile?.addresses) ? overview.profile!.addresses : [])
            try { sessionStorage.setItem('bb_authed', '1') } catch {}
          } else {
            setSession(null)
            setSavedName('')
            setSavedAddresses([])
            try { sessionStorage.removeItem('bb_authed') } catch {}
          }
        }

        if (configRes?.ok) {
          const cfg = (await configRes.json().catch(() => null)) as {
            deliveryFee?: number
            freeDeliveryAbove?: number
            couponsEnabled?: boolean
            razorpayEnabled?: boolean
            storeMode?: StoreMode
            storeModeReason?: string
            partialPaymentEnabled?: boolean
            catalogBySlug?: Record<string, { price: number; inStock: boolean; stockQuantity: number }>
          } | null
          if (cfg) {
            if (typeof cfg.deliveryFee === 'number') setDeliveryFee(cfg.deliveryFee)
            if (typeof cfg.freeDeliveryAbove === 'number') setFreeDeliveryAbove(cfg.freeDeliveryAbove)
            if (typeof cfg.couponsEnabled === 'boolean') setCouponsEnabled(cfg.couponsEnabled)
            if (typeof cfg.razorpayEnabled === 'boolean') setRazorpayEnabled(cfg.razorpayEnabled)
            if (cfg.storeMode) setStoreMode(cfg.storeMode)
            if (typeof cfg.storeModeReason === 'string') setStoreModeReason(cfg.storeModeReason)
            if (typeof cfg.partialPaymentEnabled === 'boolean') {
              setPartialPaymentEnabled(cfg.partialPaymentEnabled)
            }
            if (cfg.catalogBySlug) {
              const nextCatalog: LiveCatalogMap = {}
              for (const [slug, entry] of Object.entries(cfg.catalogBySlug)) {
                nextCatalog[slug] = {
                  price: entry.price,
                  inStock: entry.inStock,
                  stockQuantity: entry.stockQuantity,
                }
              }
              setLiveCatalog(nextCatalog)
            }
          }
        }
      } catch {
        // keep safe defaults
      } finally {
        setLoading(false)
        inFlightRef.current = null
      }
    })()
    inFlightRef.current = job
    return job
  }, [])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      await Promise.resolve()
      if (!cancelled) await loadCheckoutState()
    }
    void run()
    const handleAuthChange = () => void loadCheckoutState()
    window.addEventListener('bb-auth-change', handleAuthChange)
    window.addEventListener('bb-auth-clear', handleAuthChange)
    return () => {
      cancelled = true
      window.removeEventListener('bb-auth-change', handleAuthChange)
      window.removeEventListener('bb-auth-clear', handleAuthChange)
    }
  }, [loadCheckoutState])

  if (loading) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-border bg-white p-10 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-plum" aria-hidden="true" />
        <p className="mt-3 text-sm text-muted-foreground">Getting your checkout ready...</p>
      </div>
    )
  }

  return (
    <CheckoutClient
      session={session}
      savedName={savedName}
      savedAddresses={savedAddresses}
      deliveryFee={deliveryFee}
      freeDeliveryAbove={freeDeliveryAbove}
      couponsEnabled={couponsEnabled}
      razorpayEnabled={razorpayEnabled}
      storeMode={storeMode}
      storeModeReason={storeModeReason}
      partialPaymentEnabled={partialPaymentEnabled}
      liveCatalog={liveCatalog}
      onRefresh={() => void loadCheckoutState()}
    />
  )
}
