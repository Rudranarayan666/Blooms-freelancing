'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { apiFetch } from '@/frontend/lib/api-client'
import { AccountClient } from '@/frontend/features/account/components/account-client'
import type { CustomerSession } from '@/shared/types/auth'
import type { Product } from '@/shared/types/catalog'
import type { SavedAddress } from '@/shared/types/commerce'
import type { Order } from '@/shared/types/order'

type OverviewResponse = {
  ok?: boolean
  authenticated?: boolean
  session?: CustomerSession | null
  profile?: {
    name?: string
    addresses?: SavedAddress[]
    isProfileComplete?: boolean
    lastLoginAt?: string
  } | null
  orders?: Order[]
}

export function AccountHydrator({
  staticCatalogProducts,
  studioPhone,
}: {
  staticCatalogProducts: Product[]
  studioPhone?: string
}) {
  const searchParams = useSearchParams()
  const highlightedOrderNumber = searchParams.get('order') || undefined
  const authParam = searchParams.get('auth') || undefined
  const authErrorParam = searchParams.get('authError') || undefined

  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [session, setSession] = useState<CustomerSession | null>(null)
  const [name, setName] = useState('')
  const [isProfileComplete, setIsProfileComplete] = useState(false)
  const [lastLoginAt, setLastLoginAt] = useState<string | undefined>(undefined)
  const [orders, setOrders] = useState<Order[]>([])
  const [addresses, setAddresses] = useState<SavedAddress[]>([])
  const [catalogProducts, setCatalogProducts] = useState<Product[]>(staticCatalogProducts)
  const [resolvedPhone, setResolvedPhone] = useState(studioPhone)
  const inFlightRef = useRef<Promise<void> | null>(null)

  const loadAccountState = useCallback(async () => {
    if (inFlightRef.current) return inFlightRef.current
    const job = (async () => {
      try {
        const [overviewRes, catalogRes, statusRes] = await Promise.all([
          apiFetch('/api/account/overview'),
          staticCatalogProducts.length === 0
            ? apiFetch('/api/catalog?limit=50').catch(() => null)
            : Promise.resolve(null),
          apiFetch('/api/store-status').catch(() => null),
        ])

        if (!overviewRes.ok) {
          setSession(null)
          setOrders([])
          setAddresses([])
          if (overviewRes.status >= 500) {
            setErrorMsg('We could not reach your account right now. Please try again in a moment.')
          }
          return
        }

        const data = (await overviewRes.json().catch(() => null)) as OverviewResponse | null
        setErrorMsg(null)
        if (data?.authenticated && data.session) {
          setSession(data.session)
          setName(data.profile?.name || data.session.name || '')
          setIsProfileComplete(Boolean(data.profile?.isProfileComplete ?? data.session.isProfileComplete))
          setLastLoginAt(data.profile?.lastLoginAt)
          setAddresses(Array.isArray(data.profile?.addresses) ? data.profile!.addresses : [])
          setOrders(Array.isArray(data.orders) ? data.orders : [])
          try { sessionStorage.setItem('bb_authed', '1') } catch {}
        } else {
          setSession(null)
          setName('')
          setIsProfileComplete(false)
          setLastLoginAt(undefined)
          setAddresses([])
          setOrders([])
          try { sessionStorage.removeItem('bb_authed') } catch {}
        }

        if (catalogRes?.ok) {
          const catBody = (await catalogRes.json().catch(() => null)) as { products?: Product[] } | null
          if (Array.isArray(catBody?.products) && catBody.products.length > 0) {
            setCatalogProducts(catBody.products)
          }
        }
        if (statusRes?.ok) {
          const stBody = (await statusRes.json().catch(() => null)) as { contactPhone?: string } | null
          if (stBody?.contactPhone) setResolvedPhone(stBody.contactPhone)
        }
      } catch {
        setSession(null)
        setErrorMsg('Unable to connect right now. Please check your connection and try again.')
      } finally {
        setLoading(false)
        inFlightRef.current = null
      }
    })()
    inFlightRef.current = job
    return job
  }, [staticCatalogProducts.length])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      await Promise.resolve()
      if (!cancelled) await loadAccountState()
    }
    void run()
    const handleRefresh = () => {
      void loadAccountState()
    }
    window.addEventListener('bb-auth-change', handleRefresh)
    window.addEventListener('bb-auth-clear', handleRefresh)
    return () => {
      cancelled = true
      window.removeEventListener('bb-auth-change', handleRefresh)
      window.removeEventListener('bb-auth-clear', handleRefresh)
    }
  }, [loadAccountState])

  if (loading) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-border bg-white p-10 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-plum" aria-hidden="true" />
        <p className="mt-3 text-sm text-muted-foreground">Loading your account...</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              void loadAccountState()
            }}
            className="rounded-full border border-amber-400 px-3 py-1 font-medium hover:bg-amber-100"
          >
            Retry
          </button>
        </div>
      )}
      <AccountClient
        key={session?.uid || 'anon'}
        session={session}
        initialName={name}
        isProfileComplete={isProfileComplete}
        lastLoginAt={lastLoginAt}
        orders={orders}
        initialAddresses={addresses}
        catalogProducts={catalogProducts}
        highlightedOrderNumber={highlightedOrderNumber}
        studioPhone={resolvedPhone}
        authParam={authParam}
        authErrorParam={authErrorParam}
        onRefresh={() => void loadAccountState()}
      />
    </div>
  )
}
