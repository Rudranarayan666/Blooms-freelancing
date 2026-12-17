'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { getCartLineId, toCartSyncItems, useCart } from '@/frontend/features/cart/cart-context'
import { computeShippingFee, formatPrice, isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import type { CustomerSession } from '@/shared/types/auth'
import type { SavedAddress, StoreMode } from '@/shared/types/commerce'
import { apiFetch } from '@/frontend/lib/api-client'
import { toast } from 'sonner'
import { CheckCircle2, Loader2, MapPin, ShieldCheck, Smartphone, Tag } from 'lucide-react'
import { Checkbox } from '@/frontend/components/ui/checkbox'
import { loadRazorpayScript, type RazorpayConstructor } from '@/frontend/lib/razorpay-client'

const AuthModal = dynamic(
  () => import('@/frontend/features/auth/components/auth-modal').then((m) => m.AuthModal),
  { ssr: false },
)

export function CheckoutClient({
  session,
  savedName = '',
  savedAddresses = [],
  deliveryFee = 0,
  freeDeliveryAbove = 999,
  couponsEnabled = false,
  razorpayEnabled = false,
  storeMode: initialStoreMode = 'NORMAL',
  storeModeReason: initialStoreModeReason = '',
  partialPaymentEnabled = false,
  liveCatalog = {},
  onRefresh,
}: {
  session: CustomerSession | null
  savedName?: string
  savedAddresses?: SavedAddress[]
  deliveryFee?: number
  freeDeliveryAbove?: number
  couponsEnabled?: boolean
  razorpayEnabled?: boolean
  storeMode?: StoreMode
  storeModeReason?: string
  partialPaymentEnabled?: boolean
  liveCatalog?: Record<string, { price: number; inStock: boolean; stockQuantity: number }>
  onRefresh?: () => void
}) {
  const { items, clear, removeItem, giftNote, substitutionPreference } = useCart()
  const router = useRouter()

  const [storeMode, setStoreMode] = useState<StoreMode>(initialStoreMode)
  const [storeModeReason, setStoreModeReason] = useState(initialStoreModeReason)
  const [crPartialEnabled, setCrPartialEnabled] = useState(partialPaymentEnabled)
  const [partialQuote, setPartialQuote] = useState<{
    eligible: boolean
    minOnlinePayable: number
    maxOnlinePayable: number
    selectedOnlinePayable: number
    remainingBalance: number
  } | null>(null)
  const [requestedOnlineAmount, setRequestedOnlineAmount] = useState<string>('')
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authModalStep, setAuthModalStep] = useState<'phone' | 'profile'>('phone')
  const [pendingSubmitOnAuth, setPendingSubmitOnAuth] = useState(false)
  const [isVerified, setIsVerified] = useState(Boolean(session && session.phoneVerified !== false))
  const [profileComplete, setProfileComplete] = useState(session ? session.isProfileComplete !== false : false)
  const [agreedTerms, setAgreedTerms] = useState(false)
  const [loading, setLoading] = useState(false)
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState('')
  const [couponDiscount, setCouponDiscount] = useState(0)
  const [quoteSubtotalState, setQuoteSubtotalState] = useState<{
    signature: string
    subtotal: number
  } | null>(null)
  const [quotedShipping, setQuotedShipping] = useState<number | null>(null)
  const [shippingZoneLabel, setShippingZoneLabel] = useState<string>('')
  const [zoneIncompatibleItems, setZoneIncompatibleItems] = useState<string[]>([])
  const [applyingCoupon, setApplyingCoupon] = useState(false)

  const defaultAddr = savedAddresses[0]
  const [formData, setFormData] = useState({
    name: savedName || session?.name || '',
    address: defaultAddr?.address || '',
    addressLine2: defaultAddr?.addressLine2 || '',
    city: defaultAddr?.city || 'Thane',
    pincode: defaultAddr?.pincode || '',
    deliveryInstructions: defaultAddr?.deliveryInstructions || '',
    notes: giftNote || '',
  })

  useEffect(() => {
    let active = true
    apiFetch('/api/store-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: {
        storeMode?: StoreMode
        storeModeReason?: string
        partialPaymentEnabled?: boolean
      } | null) => {
        if (!active || !data) return
        if (data.storeMode) setStoreMode(data.storeMode)
        if (typeof data.storeModeReason === 'string') setStoreModeReason(data.storeModeReason)
        if (typeof data.partialPaymentEnabled === 'boolean') {
          setCrPartialEnabled(data.partialPaymentEnabled)
        }
      })
      .catch(() => null)
    return () => {
      active = false
    }
  }, [])

  const syncItems = toCartSyncItems(items)
  const itemsSignature = JSON.stringify(syncItems)

  useEffect(() => {
    const cleanPin = formData.pincode.trim()
    const hasHamper = items.some((i) => i.itemType === 'custom-hamper')
    if (items.length === 0 || (!/^\d{6}$/.test(cleanPin) && !hasHamper)) {
      return
    }
    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch('/api/cart/quote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: toCartSyncItems(items),
            ...(/^\d{6}$/.test(cleanPin) ? { pincode: cleanPin } : {}),
            ...(appliedCoupon ? { couponCode: appliedCoupon } : {}),
            ...(crPartialEnabled && requestedOnlineAmount
              ? { requestedOnlineAmount: Number(requestedOnlineAmount) }
              : {}),
          }),
        })
        const raw = (await res.json().catch(() => null)) as {
          quote?: {
            subtotal?: number
            shippingFee?: number
            shippingZone?: string
            deliveryCompatible?: boolean
            incompatibleProducts?: string[]
            discountAmount?: number
            couponCode?: string
            couponError?: string
            partialPayment?: {
              eligible: boolean
              minOnlinePayable: number
              maxOnlinePayable: number
              selectedOnlinePayable: number
              remainingBalance: number
            }
          }
          subtotal?: number
          shippingFee?: number
          shippingZone?: string
          deliveryCompatible?: boolean
          incompatibleProducts?: string[]
          discountAmount?: number
          couponCode?: string
          couponError?: string
          partialPayment?: {
            eligible: boolean
            minOnlinePayable: number
            maxOnlinePayable: number
            selectedOnlinePayable: number
            remainingBalance: number
          }
        } | null
        const data = raw?.quote ?? raw
        if (cancelled || !res.ok || !data) return
        if (typeof data.subtotal === 'number') {
          setQuoteSubtotalState({ signature: itemsSignature, subtotal: data.subtotal })
        }
        if (/^\d{6}$/.test(cleanPin) && typeof data.shippingFee === 'number') {
          setQuotedShipping(data.shippingFee)
        }
        if (data.partialPayment) {
          setPartialQuote(data.partialPayment)
        }
        setShippingZoneLabel(
          data.shippingZone === 'local-mumbai-thane'
            ? 'Mumbai & Thane Express Zone'
            : data.shippingZone === 'pan-india'
              ? 'Pan-India Shipping Zone'
              : '',
        )
        setZoneIncompatibleItems(
          data.deliveryCompatible === false ? (data.incompatibleProducts ?? []) : [],
        )
        if (appliedCoupon) {
          if (data.couponError) {
            setCouponDiscount(0)
          } else if (typeof data.discountAmount === 'number') {
            setCouponDiscount(data.discountAmount)
          }
        }
      } catch {
        // fallback silently to client threshold estimate
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [formData.pincode, items, itemsSignature, appliedCoupon, crPartialEnabled, requestedOnlineAmount])

  const hasValidPin = /^\d{6}$/.test(formData.pincode.trim()) && items.length > 0
  const effectiveZoneLabel = hasValidPin ? shippingZoneLabel : ''
  const effectiveIncompatibleItems = hasValidPin ? zoneIncompatibleItems : []

  const clientSubtotal = items.reduce(
    (sum, it) =>
      sum + (it.itemType === 'custom-hamper' ? it.price : (liveCatalog[it.slug]?.price ?? it.price)) * it.qty,
    0,
  )
  const effectiveSubtotal =
    quoteSubtotalState?.signature === itemsSignature ? quoteSubtotalState.subtotal : clientSubtotal
  const effectiveQuotedShipping = hasValidPin ? quotedShipping : null
  const shippingCost =
    effectiveQuotedShipping !== null
      ? effectiveQuotedShipping
      : computeShippingFee(effectiveSubtotal, deliveryFee, freeDeliveryAbove)
  const orderTotal = Math.max(0, effectiveSubtotal - couponDiscount + shippingCost)

  async function handleApplyCoupon() {
    const code = couponInput.trim().toUpperCase()
    if (!code) {
      setAppliedCoupon('')
      setCouponDiscount(0)
      setQuotedShipping(null)
      return
    }
    setApplyingCoupon(true)
    try {
      const cleanPin = /^\d{6}$/.test(formData.pincode.trim()) ? formData.pincode.trim() : undefined
      const res = await apiFetch('/api/cart/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: toCartSyncItems(items),
          pincode: cleanPin,
          couponCode: code,
        }),
      })
      const raw = (await res.json().catch(() => null)) as {
        quote?: {
          discountAmount?: number
          shippingFee?: number
          couponCode?: string
          couponError?: string
        }
        discountAmount?: number
        shippingFee?: number
        couponCode?: string
        couponError?: string
        error?: string
      } | null
      const data = raw?.quote ?? raw
      if (!res.ok) {
        toast.error(raw?.error || 'Could not validate coupon right now.')
        return
      }
      if (data?.couponError) {
        toast.error(data.couponError)
        setAppliedCoupon('')
        setCouponDiscount(0)
        return
      }
      setAppliedCoupon(data?.couponCode || code)
      setCouponDiscount(data?.discountAmount ?? 0)
      if (typeof data?.shippingFee === 'number') setQuotedShipping(data.shippingFee)
      toast.success(`Coupon ${code} applied!`)
    } finally {
      setApplyingCoupon(false)
    }
  }

  const hasUnavailableItem = items.some((it) => {
    const live = liveCatalog[it.slug]
    if (live) {
      if (!live.inStock) return true
      if (live.stockQuantity > 0 && it.qty > live.stockQuantity) return true
    }
    if (it.itemType === 'custom-hamper' && it.addonSlugs?.length) {
      return it.addonSlugs.some((addon) => {
        const liveAddon = liveCatalog[addon.slug]
        if (!liveAddon) return false
        return !liveAddon.inStock || (liveAddon.stockQuantity > 0 && addon.qty * it.qty > liveAddon.stockQuantity)
      })
    }
    return false
  })

  function applySavedAddress(addr: SavedAddress) {
    setFormData((prev) => ({
      ...prev,
      address: addr.address,
      addressLine2: addr.addressLine2 || '',
      city: addr.city,
      pincode: addr.pincode,
      deliveryInstructions: addr.deliveryInstructions || prev.deliveryInstructions,
    }))
  }

  const handlePlaceOrder = async (bypassAuthCheck = false) => {
    if (storeMode !== 'NORMAL') {
      toast.error(storeModeReason || 'New orders are temporarily paused.')
      return
    }
    if (items.length === 0) {
      toast.error('Your cart is empty')
      return
    }
    if (!agreedTerms) {
      toast.error('Please accept the Terms & Conditions and Privacy Policy to continue.')
      return
    }
    if (!isVerified && !bypassAuthCheck) {
      setAuthModalStep('phone')
      setPendingSubmitOnAuth(true)
      setAuthModalOpen(true)
      return
    }
    if (!profileComplete && !bypassAuthCheck) {
      setAuthModalStep('profile')
      setPendingSubmitOnAuth(true)
      setAuthModalOpen(true)
      toast.info('Please complete your name and default delivery address first.')
      return
    }
    if (formData.name.trim().length < 2) {
      toast.error('Please enter recipient / full name')
      return
    }
    if (formData.address.trim().length < 5) {
      toast.error('Please enter full delivery address with landmark')
      return
    }
    if (formData.city.trim().length < 2) {
      toast.error('Please enter delivery city')
      return
    }
    if (!/^\d{6}$/.test(formData.pincode.trim())) {
      toast.error('Please enter a valid 6-digit pincode')
      return
    }

    const subLabel =
      substitutionPreference === 'confirm-whatsapp'
        ? '[Substitution: Ask me on WhatsApp before changing stems/shades]'
        : '[Substitution: Artist choice matching theme]'
    const combinedNotes = [formData.notes.trim(), subLabel]
      .filter(Boolean)
      .join(' ')
      .slice(0, 500)

    const customerPayload = {
      name: formData.name.trim(),
      address: formData.address.trim(),
      addressLine2: formData.addressLine2.trim(),
      city: formData.city.trim(),
      pincode: formData.pincode.trim(),
      deliveryInstructions: formData.deliveryInstructions.trim(),
      notes: combinedNotes,
    }

    setLoading(true)
    try {
      if (razorpayEnabled) {
        const sdkLoaded = await loadRazorpayScript()
        if (!sdkLoaded) {
          toast.error('Could not load Razorpay checkout. Please try again.')
          return
        }
      }

      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `chk_${crypto.randomUUID()}`
          : `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`

      const res = await apiFetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: toCartSyncItems(items),
          customer: customerPayload,
          ...(appliedCoupon ? { couponCode: appliedCoupon } : {}),
          substitutionPreference,
          personalisation: formData.notes.trim() ? { giftNote: formData.notes.trim().slice(0, 250) } : undefined,
          ...(crPartialEnabled && requestedOnlineAmount
            ? { requestedOnlineAmount: Number(requestedOnlineAmount) }
            : {}),
          paymentMethod: razorpayEnabled ? 'razorpay' : 'prepaid-whatsapp',
          idempotencyKey,
        }),
      })

      const data = (await res.json().catch(() => null)) as {
        orderNumber?: string
        error?: string
        razorpay?: {
          keyId: string
          orderId: string
          amountPaise: number
          currency: string
        } | null
      } | null

      if (!res.ok || !data?.orderNumber) {
        const errData = data as { error?: string; code?: string } | null
        if (errData?.code === 'PROFILE_INCOMPLETE') {
          setProfileComplete(false)
          setAuthModalStep('profile')
          setPendingSubmitOnAuth(true)
          setAuthModalOpen(true)
        }
        toast.error(errData?.error || 'Failed to place order. Please check your details.')
        return
      }

      if (razorpayEnabled && data.razorpay?.orderId) {
        const RazorpayCtor = (window as unknown as { Razorpay: RazorpayConstructor }).Razorpay
        const rzp = new RazorpayCtor({
          key: data.razorpay.keyId,
          amount: data.razorpay.amountPaise,
          currency: data.razorpay.currency,
          name: 'Bloom Blossom',
          description: `Order #${data.orderNumber}`,
          order_id: data.razorpay.orderId,
          prefill: {
            name: customerPayload.name,
            contact: session?.phone ?? undefined,
          },
          theme: { color: '#121212' },
          handler: async (paymentResp) => {
            try {
              const verifyRes = await apiFetch('/api/payments/razorpay/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  orderNumber: data.orderNumber,
                  ...paymentResp,
                }),
              })
              const verifyBody = (await verifyRes.json().catch(() => null)) as { error?: string } | null
              if (verifyRes.ok) {
                clear()
                toast.success('Payment verified and order confirmed!')
                router.push(`/account?order=${encodeURIComponent(data.orderNumber!)}`)
              } else {
                toast.error(
                  verifyBody?.error || 'Payment verification pending. Check your order history.',
                )
                router.push(`/account?order=${encodeURIComponent(data.orderNumber!)}`)
              }
            } catch {
              toast.error('Network issue during verification. Check order status under My Account.')
              router.push(`/account?order=${encodeURIComponent(data.orderNumber!)}`)
            }
          },
          modal: {
            ondismiss: () => {
              toast.info('Payment paused. Your reserved order is visible under My Account.')
            },
          },
        })
        rzp.open()
        return
      }

      clear()
      toast.success('Order reserved! Complete prepaid UPI confirmation on the next screen.')
      router.push(`/account?order=${encodeURIComponent(data.orderNumber)}`)
    } catch (err) {
      console.error(err)
      toast.error('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (items.length === 0) {
    return (
      <div className="py-20 text-center">
        <p className="text-lg text-muted-foreground">Your cart is empty.</p>
        <button
          type="button"
          onClick={() => router.push('/shop')}
          className="mt-6 inline-flex rounded-full bg-foreground px-7 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black/85"
        >
          Browse All Products
        </button>
      </div>
    )
  }

  return (
    <>
      <div className="grid gap-10 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Customer verification & autofill status bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border border-border bg-white p-4">
            {isVerified ? (
              <>
                <div className="flex items-center gap-2 text-xs text-foreground">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  <span>
                    Mobile verified:{' '}
                    <strong className="font-semibold">{session?.phone || 'Active session'}</strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {!profileComplete && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModalStep('profile')
                        setAuthModalOpen(true)
                      }}
                      className="rounded-full bg-foreground px-3 py-1 text-[11px] font-medium text-white hover:bg-black/85"
                    >
                      Complete profile
                    </button>
                  )}
                  <Link
                    href="/account"
                    className="text-xs font-semibold text-plum hover:underline"
                  >
                    Manage addresses →
                  </Link>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Smartphone className="h-4 w-4 text-plum" />
                  <span>Sign in to autofill saved delivery addresses</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingSubmitOnAuth(false)
                    setAuthModalOpen(true)
                  }}
                  className="rounded-full border border-foreground px-4 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-foreground hover:text-white"
                >
                  Sign in
                </button>
              </>
            )}
          </div>

          {savedAddresses.length > 0 && (
            <div className="border border-border bg-blush-soft p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-plum">
                Saved delivery addresses
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {savedAddresses.map((addr, idx) => (
                  <button
                    key={`${addr.pincode}-${idx}`}
                    type="button"
                    onClick={() => applySavedAddress(addr)}
                    className="inline-flex items-center gap-1.5 border border-border bg-white px-3 py-1.5 text-xs text-foreground transition-colors hover:border-foreground"
                  >
                    <MapPin className="h-3.5 w-3.5 text-plum" />
                    <span className="max-w-[220px] truncate">
                      {addr.address}, {addr.city} ({addr.pincode})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <h2 className="mb-4 text-xl font-medium text-foreground">Delivery Details</h2>
            <div className="space-y-4">
              <div>
                <label htmlFor="checkout-name" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-foreground">
                  Full Name *
                </label>
                <input
                  id="checkout-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Recipient or sender full name"
                  className="h-11 w-full border border-border bg-white px-3.5 text-sm text-foreground outline-none focus:border-foreground"
                />
              </div>
              <div>
                <label htmlFor="checkout-address" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-foreground">
                  Full Address &amp; Landmark *
                </label>
                <input
                  id="checkout-address"
                  type="text"
                  required
                  autoComplete="street-address"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="House/Flat no., building, street, landmark"
                  className="h-11 w-full border border-border bg-white px-3.5 text-sm text-foreground outline-none focus:border-foreground"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="checkout-address2" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-foreground">
                    Apartment / Floor / Wing (Optional)
                  </label>
                  <input
                    id="checkout-address2"
                    type="text"
                    autoComplete="address-line2"
                    value={formData.addressLine2}
                    onChange={(e) => setFormData({ ...formData, addressLine2: e.target.value })}
                    placeholder="Tower, floor, society gate"
                    className="h-11 w-full border border-border bg-white px-3.5 text-sm text-foreground outline-none focus:border-foreground"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-instructions" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-foreground">
                    Delivery Instructions (Optional)
                  </label>
                  <input
                    id="checkout-instructions"
                    type="text"
                    value={formData.deliveryInstructions}
                    onChange={(e) => setFormData({ ...formData, deliveryInstructions: e.target.value })}
                    placeholder="Call on arrival / leave with security"
                    className="h-11 w-full border border-border bg-white px-3.5 text-sm text-foreground outline-none focus:border-foreground"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="checkout-city" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-foreground">
                    City *
                  </label>
                  <input
                    id="checkout-city"
                    type="text"
                    required
                    autoComplete="address-level2"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="h-11 w-full border border-border bg-white px-3.5 text-sm text-foreground outline-none focus:border-foreground"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-pincode" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-foreground">
                    6-Digit Pincode *
                  </label>
                  <input
                    id="checkout-pincode"
                    type="text"
                    required
                    maxLength={6}
                    inputMode="numeric"
                    autoComplete="postal-code"
                    value={formData.pincode}
                    onChange={(e) =>
                      setFormData({ ...formData, pincode: e.target.value.replace(/\D/g, '') })
                    }
                    placeholder="400612"
                    className="h-11 w-full border border-border bg-white px-3.5 text-sm text-foreground outline-none focus:border-foreground"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="checkout-notes" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-foreground">
                  Gift Card Message &amp; Delivery Slot Notes (Optional)
                </label>
                <textarea
                  id="checkout-notes"
                  rows={3}
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Gift note text, ribbon colour preference, or preferred delivery timing..."
                  className="w-full border border-border bg-white px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-foreground"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="border border-border bg-blush-soft p-6 md:p-7">
            <h2 className="mb-5 text-xl font-medium text-foreground">Order Summary</h2>
            <ul className="mb-5 flex flex-col gap-4 border-b border-border pb-5">
              {items.map((item) => {
                const lineId = getCartLineId(item)
                const live = liveCatalog[item.slug]
                const soldOut = live ? !live.inStock : false
                const addonUnavailable =
                  item.itemType === 'custom-hamper' &&
                  Boolean(
                    item.addonSlugs?.some((addon) => {
                      const liveAddon = liveCatalog[addon.slug]
                      if (!liveAddon) return false
                      return (
                        !liveAddon.inStock ||
                        (liveAddon.stockQuantity > 0 && addon.qty * item.qty > liveAddon.stockQuantity)
                      )
                    }),
                  )
                const overStock =
                  addonUnavailable || (live && live.stockQuantity > 0 ? item.qty > live.stockQuantity : false)
                const livePrice =
                  item.itemType === 'custom-hamper' ? item.price : (live?.price ?? item.price)
                return (
                <li key={lineId} className="flex gap-3.5">
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden border border-border bg-white">
                    <Image
                      src={item.image || DEFAULT_PRODUCT_IMAGE}
                      alt={item.name}
                      fill
                      unoptimized={isUnoptimizedImageSrc(item.image)}
                      sizes="64px"
                      className="object-cover"
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-center">
                    <span className="line-clamp-2 text-sm font-medium text-foreground">
                      {item.name}
                    </span>
                    {item.itemType === 'custom-hamper' && item.addonSlugs && item.addonSlugs.length > 0 && (
                      <span className="mt-0.5 text-[11px] text-muted-foreground">
                        Add-ons: {item.addonSlugs.map((a) => `${a.qty}× ${a.name ?? a.slug}`).join(', ')}
                      </span>
                    )}
                    <span className="mt-1 text-xs text-muted-foreground">Qty: {item.qty}</span>
                    {(soldOut || overStock) && (
                      <div className="mt-1 flex items-center gap-2 text-[11px] font-semibold text-sale">
                        <span>
                          {soldOut
                            ? 'Sold out'
                            : addonUnavailable
                              ? 'Add-on unavailable'
                              : `Only ${live?.stockQuantity} left`}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeItem(lineId)}
                          className="underline"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center text-sm font-bold text-foreground">
                    {formatPrice(livePrice * item.qty)}
                  </div>
                </li>
                )
              })}
            </ul>

            {couponsEnabled && (
              <div className="mb-4 flex gap-2 border-b border-border pb-4">
                <label htmlFor="checkout-coupon" className="sr-only">
                  Coupon code
                </label>
                <div className="relative flex-1">
                  <Tag className="pointer-events-none absolute left-2.5 top-3 h-3.5 w-3.5 text-muted-foreground" />
                  <input
                    id="checkout-coupon"
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Have a coupon code?"
                    className="h-9 w-full border border-border bg-white pl-8 pr-2.5 text-xs uppercase outline-none focus:border-foreground"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyCoupon}
                  disabled={applyingCoupon}
                  className="h-9 rounded-full border border-foreground px-4 text-xs font-medium text-foreground hover:bg-foreground hover:text-white disabled:opacity-50"
                >
                  {applyingCoupon ? '...' : appliedCoupon ? 'Update' : 'Apply'}
                </button>
                {appliedCoupon && (
                  <button
                    type="button"
                    onClick={() => {
                      setCouponInput('')
                      setAppliedCoupon('')
                      setCouponDiscount(0)
                    }}
                    className="h-9 rounded-full border border-border px-3 text-xs text-muted-foreground hover:border-foreground hover:text-foreground"
                  >
                    Remove
                  </button>
                )}
              </div>
            )}

            <div className="space-y-2 border-b border-border pb-4 text-xs text-foreground/80">
              <div className="flex justify-between">
                <span>Items Subtotal</span>
                <span className="font-semibold text-foreground">{formatPrice(effectiveSubtotal)}</span>
              </div>
              {couponDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Coupon Discount ({appliedCoupon})</span>
                  <span className="font-semibold">-{formatPrice(couponDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Delivery Charges</span>
                <span>
                  {quotedShipping !== null || deliveryFee > 0
                    ? shippingCost === 0
                      ? 'Free (threshold met)'
                      : formatPrice(shippingCost)
                    : 'Confirmed via WhatsApp by pincode'}
                </span>
              </div>
              {effectiveZoneLabel && (
                <div className="flex justify-between text-[11px] text-plum">
                  <span>Service Zone</span>
                  <span className="font-medium">{effectiveZoneLabel}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Payment Method</span>
                <span className="font-bold text-plum">
                  {razorpayEnabled
                    ? 'Prepaid Online (UPI / Cards / NetBanking)'
                    : 'Prepaid Only (UPI / WhatsApp)'}
                </span>
              </div>
            </div>

            <div className="my-4 flex items-baseline justify-between text-base font-bold text-foreground">
              <span>Total Order Value</span>
              <span className="text-lg text-sale">{formatPrice(orderTotal)}</span>
            </div>

            {crPartialEnabled && partialQuote?.eligible && (
              <div className="mb-4 rounded-lg border border-plum/30 bg-white p-3.5 text-xs">
                <p className="font-bold text-plum">Partial Advance Payment Available</p>
                <p className="mt-1 text-muted-foreground">
                  Pay minimum online advance{' '}
                  <strong className="text-foreground">
                    {formatPrice(partialQuote.minOnlinePayable)}
                  </strong>{' '}
                  via Razorpay and pay the remaining balance directly to Bloom Blossom at handover.
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <label htmlFor="online-advance-amt" className="font-semibold text-foreground">
                    Pay Online Now (₹):
                  </label>
                  <input
                    id="online-advance-amt"
                    type="number"
                    min={partialQuote.minOnlinePayable}
                    max={orderTotal}
                    value={requestedOnlineAmount || String(partialQuote.selectedOnlinePayable)}
                    onChange={(e) => setRequestedOnlineAmount(e.target.value)}
                    className="h-8 w-28 border border-border px-2 text-xs font-semibold outline-none focus:border-foreground"
                  />
                </div>
                <p className="mt-1.5 text-[11px] font-medium text-foreground">
                  Remaining direct handover balance:{' '}
                  <strong>{formatPrice(partialQuote.remainingBalance)}</strong>
                </p>
              </div>
            )}

            {storeMode !== 'NORMAL' && (
              <div className="mb-4 rounded-lg border border-destructive/40 bg-destructive/5 p-3.5 text-xs text-destructive">
                <p className="font-bold">New Orders Temporarily Paused</p>
                <p className="mt-1">
                  {storeModeReason ||
                    'Our studio has temporarily paused new bookings. Existing orders continue as scheduled.'}
                </p>
              </div>
            )}

            <div className="mb-4 flex items-start gap-2 bg-white p-3 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
              <span>
                {crPartialEnabled && partialQuote?.eligible
                  ? 'Courier COD is not offered. Crafting begins once your online advance is verified; settle the remaining balance directly with Bloom Blossom at handover (cash, direct UPI, or bank transfer).'
                  : 'Courier COD is not offered. Crafting begins once your payment (or eligible advance) is verified.'}
              </span>
            </div>

            <div className="mb-3">
              <Checkbox id="checkout-terms" checked={agreedTerms} onCheckedChange={setAgreedTerms}>
                I accept the{' '}
                <Link href="/policies/terms-and-conditions" className="font-medium text-plum underline">
                  Terms &amp; Conditions
                </Link>
                ,{' '}
                <Link href="/policies/privacy-policy" className="font-medium text-plum underline">
                  Privacy Policy
                </Link>
                , and handmade substitution guidelines.
              </Checkbox>
            </div>

            {effectiveIncompatibleItems.length > 0 && (
              <div className="mb-3 border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <strong>Local Mumbai/Thane fresh flower notice:</strong>{' '}
                {effectiveIncompatibleItems.join(', ')} deliver only to Mumbai &amp; Thane pincodes.
                Remove fresh flowers or enter a Mumbai/Thane pincode to proceed.
              </div>
            )}

            <button
              type="button"
              onClick={() => void handlePlaceOrder()}
              disabled={
                storeMode !== 'NORMAL' ||
                loading ||
                hasUnavailableItem ||
                effectiveIncompatibleItems.length > 0 ||
                !agreedTerms
              }
              className="flex h-12 w-full items-center justify-center rounded-full bg-foreground px-6 text-sm font-medium text-white transition-colors hover:bg-black/85 disabled:opacity-50"
            >
              {storeMode !== 'NORMAL' ? (
                'Checkout Temporarily Paused'
              ) : loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : razorpayEnabled ? (
                `Pay ${formatPrice(crPartialEnabled && partialQuote?.eligible ? partialQuote.selectedOnlinePayable : orderTotal)} Now`
              ) : (
                'Confirm Prepaid Order'
              )}
            </button>
            {!isVerified && (
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Verify your phone number via OTP to save your order and view order status.
              </p>
            )}
          </div>
        </div>
      </div>

      {authModalOpen && (
        <AuthModal
          isOpen={authModalOpen}
          initialStep={authModalStep}
          onClose={() => {
            setAuthModalOpen(false)
            setPendingSubmitOnAuth(false)
          }}
          onSuccess={() => {
            setIsVerified(true)
            setProfileComplete(true)
            setAuthModalOpen(false)
            const shouldSubmit = pendingSubmitOnAuth
            setPendingSubmitOnAuth(false)
            if (onRefresh) onRefresh()
            else router.refresh()
            if (shouldSubmit) {
              void handlePlaceOrder(true)
            }
          }}
        />
      )}
    </>
  )
}
