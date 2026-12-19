'use client'

import { useEffect, useRef, useState } from 'react'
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
    totalAmount: number
    partialPaymentFee: number
    eligible: boolean
    minOnlinePayable: number
    maxOnlinePayable: number
    selectedOnlinePayable: number
    remainingBalance: number
  } | null>(null)
  const [paymentChoice, setPaymentChoice] = useState<'full' | 'partial'>('full')
  const [requestedOnlineAmount, setRequestedOnlineAmount] = useState<string>('')
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authModalStep, setAuthModalStep] = useState<'phone' | 'profile'>('phone')
  const [pendingSubmitOnAuth, setPendingSubmitOnAuth] = useState(false)
  const [verifiedOverride, setVerifiedOverride] = useState<{
    uid: string
    value: boolean
  } | null>(null)
  const [profileOverride, setProfileOverride] = useState<{
    uid: string
    value: boolean
  } | null>(null)
  const sessionUidKey = session?.uid || 'anon'
  const isVerified =
    verifiedOverride?.uid === sessionUidKey
      ? verifiedOverride.value
      : Boolean(session && session.phoneVerified !== false)
  const profileComplete =
    profileOverride?.uid === sessionUidKey
      ? profileOverride.value
      : session
        ? session.isProfileComplete !== false
        : false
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
  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null)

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
    if (items.length === 0) {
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
            paymentChoice: crPartialEnabled ? paymentChoice : 'full',
            ...(crPartialEnabled && paymentChoice === 'partial' && requestedOnlineAmount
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
              totalAmount: number
              partialPaymentFee: number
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
            totalAmount: number
            partialPaymentFee: number
            eligible: boolean
            minOnlinePayable: number
            maxOnlinePayable: number
            selectedOnlinePayable: number
            remainingBalance: number
          }
        } | null
        const data = raw?.quote ?? raw
        if (cancelled) return
        if (!res.ok || !data) {
          setQuotedShipping(null)
          setPartialQuote(null)
          setShippingZoneLabel('')
          setZoneIncompatibleItems([])
          return
        }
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
            setAppliedCoupon('')
          } else if (typeof data.discountAmount === 'number') {
            setCouponDiscount(data.discountAmount)
          }
        }
      } catch {
        setQuotedShipping(null)
        setPartialQuote(null)
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [formData.pincode, items, itemsSignature, appliedCoupon, crPartialEnabled, paymentChoice, requestedOnlineAmount])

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
      : computeShippingFee(Math.max(0, effectiveSubtotal - couponDiscount), deliveryFee, freeDeliveryAbove)
  const baseOrderTotal = Math.max(0, effectiveSubtotal - couponDiscount + shippingCost)

  // Partial payment is offered only when the admin enabled it AND the cart
  // qualifies (min advance is below the order total).
  const partialCapable =
    crPartialEnabled &&
    partialQuote !== null &&
    partialQuote.minOnlinePayable < partialQuote.maxOnlinePayable
  const effectiveChoice: 'full' | 'partial' =
    partialCapable && paymentChoice === 'partial' ? 'partial' : 'full'
  const partialMinAdvance = partialQuote?.minOnlinePayable ?? baseOrderTotal
  const partialMaxAdvance = partialQuote?.maxOnlinePayable ?? baseOrderTotal
  const configuredPartialFee = partialQuote?.partialPaymentFee ?? 0
  const parsedRequestedOnline = Number(requestedOnlineAmount)
  const clampedRequestedOnline =
    requestedOnlineAmount.trim() !== '' && Number.isFinite(parsedRequestedOnline)
      ? Math.min(
          partialMaxAdvance,
          Math.max(partialMinAdvance, Math.round(parsedRequestedOnline)),
        )
      : partialMinAdvance
  const partialFeeAmount =
    effectiveChoice === 'partial' && clampedRequestedOnline < baseOrderTotal
      ? configuredPartialFee
      : 0
  const orderTotal = baseOrderTotal + partialFeeAmount
  const onlinePayable =
    effectiveChoice === 'partial' ? clampedRequestedOnline : baseOrderTotal
  const dueAtDelivery =
    effectiveChoice === 'partial' ? Math.max(0, orderTotal - onlinePayable) : 0

  function selectPaymentChoice(choice: 'full' | 'partial') {
    if (choice === 'partial' && !partialCapable) return
    setPaymentChoice(choice)
    if (choice === 'partial' && !requestedOnlineAmount) {
      setRequestedOnlineAmount(String(partialMinAdvance))
    }
  }

  async function handleApplyCoupon() {
    const code = couponInput.trim().toUpperCase()
    if (!code) {
      setAppliedCoupon('')
      setCouponDiscount(0)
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
          paymentChoice: crPartialEnabled ? paymentChoice : 'full',
          ...(crPartialEnabled && paymentChoice === 'partial' && requestedOnlineAmount
            ? { requestedOnlineAmount: Number(requestedOnlineAmount) }
            : {}),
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
    } catch {
      toast.error('Could not check that coupon right now. Please try again.')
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
    const trimmedNotes = formData.notes.trim().slice(0, Math.max(0, 498 - subLabel.length))
    const combinedNotes = [trimmedNotes, subLabel].filter(Boolean).join(' ')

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

      const checkoutSignature = JSON.stringify({
        itemsSignature,
        pincode: customerPayload.pincode,
        coupon: appliedCoupon,
        choice: crPartialEnabled ? effectiveChoice : 'full',
        onlinePayable: crPartialEnabled && effectiveChoice === 'partial' ? onlinePayable : 0,
        method: razorpayEnabled ? 'razorpay' : 'prepaid-whatsapp',
      })
      if (idempotencyRef.current?.signature !== checkoutSignature) {
        idempotencyRef.current = {
          signature: checkoutSignature,
          key:
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? `chk_${crypto.randomUUID()}`
              : `chk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
        }
      }
      const idempotencyKey = idempotencyRef.current.key

      const res = await apiFetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: toCartSyncItems(items),
          customer: customerPayload,
          ...(appliedCoupon ? { couponCode: appliedCoupon } : {}),
          substitutionPreference,
          personalisation: formData.notes.trim() ? { giftNote: formData.notes.trim().slice(0, 250) } : undefined,
          paymentChoice: crPartialEnabled ? effectiveChoice : 'full',
          ...(crPartialEnabled && effectiveChoice === 'partial'
            ? { requestedOnlineAmount: onlinePayable }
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
        if (errData?.code === 'PHONE_NOT_VERIFIED') {
          setVerifiedOverride({ uid: sessionUidKey, value: false })
          setAuthModalStep('phone')
          setPendingSubmitOnAuth(true)
          setAuthModalOpen(true)
        } else if (errData?.code === 'PROFILE_INCOMPLETE') {
          setProfileOverride({ uid: sessionUidKey, value: false })
          setAuthModalStep('profile')
          setPendingSubmitOnAuth(true)
          setAuthModalOpen(true)
        }
        toast.error(errData?.error || 'Failed to place order. Please check your details.')
        return
      }

      if (razorpayEnabled && data.razorpay?.orderId) {
        const RazorpayCtor = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay
        if (typeof RazorpayCtor !== 'function') {
          toast.error('Payment window could not open. Please disable blockers and retry.')
          return
        }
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
                idempotencyRef.current = null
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
        rzp.on?.('payment.failed', (resp) => {
          toast.error(resp?.error?.description || 'Payment failed. Please try again or use another method.')
        })
        rzp.open()
        return
      }

      idempotencyRef.current = null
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
            ) : session ? (
              <>
                <div className="flex items-center gap-2 text-xs text-amber-950">
                  <Smartphone className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    Signed in{session.email ? ` (${session.email})` : ''}. Verify your mobile number
                    via one-time OTP to place your order.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingSubmitOnAuth(false)
                    setAuthModalStep('phone')
                    setAuthModalOpen(true)
                  }}
                  className="rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-black/85"
                >
                  Verify Mobile
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Smartphone className="h-4 w-4 text-plum" />
                  <span>Sign in with Google or mobile OTP to autofill saved delivery addresses</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingSubmitOnAuth(false)
                    setAuthModalStep('phone')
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
                      ? 'Free Delivery'
                      : formatPrice(shippingCost)
                    : 'Confirmed via WhatsApp by pincode'}
                </span>
              </div>
              {partialFeeAmount > 0 && (
                <div className="flex justify-between">
                  <span>Balance-at-delivery fee</span>
                  <span className="font-semibold text-foreground">
                    {formatPrice(partialFeeAmount)}
                  </span>
                </div>
              )}
              {effectiveZoneLabel && (
                <div className="flex justify-between text-[11px] text-plum">
                  <span>Service Zone</span>
                  <span className="font-medium">{effectiveZoneLabel}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Payment Method</span>
                <span className="text-right font-bold text-plum">
                  {effectiveChoice === 'partial'
                    ? 'Online advance now + balance at delivery'
                    : razorpayEnabled
                      ? 'Full payment online (UPI / Cards / NetBanking)'
                      : 'Prepaid Only (UPI / WhatsApp)'}
                </span>
              </div>
            </div>

            <div className="my-4 flex items-baseline justify-between text-base font-bold text-foreground">
              <span>Total Order Value</span>
              <span className="text-lg text-sale">{formatPrice(orderTotal)}</span>
            </div>

            {crPartialEnabled && (
              <div className="mb-4">
                <h3 id="payment-choice-label" className="mb-2.5 text-sm font-bold text-foreground">
                  How would you like to pay?
                </h3>
                <div
                  role="radiogroup"
                  aria-labelledby="payment-choice-label"
                  className="space-y-2.5"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={effectiveChoice === 'full'}
                    onClick={() => selectPaymentChoice('full')}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum ${
                      effectiveChoice === 'full'
                        ? 'border-plum bg-white ring-1 ring-plum'
                        : 'border-border bg-white hover:border-plum/50'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                        effectiveChoice === 'full' ? 'border-plum' : 'border-muted-foreground/50'
                      }`}
                    >
                      {effectiveChoice === 'full' && (
                        <span className="h-2 w-2 rounded-full bg-plum" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-foreground">Pay in full</span>
                        <span className="rounded-full bg-blush-soft px-2.5 py-0.5 text-[10px] font-semibold text-plum">
                          {configuredPartialFee > 0
                            ? `Save ${formatPrice(configuredPartialFee)}`
                            : 'Nothing due at delivery'}
                        </span>
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                        Pay{' '}
                        <strong className="font-semibold text-foreground">
                          {formatPrice(baseOrderTotal)}
                        </strong>{' '}
                        now. Your order is fully paid before delivery.
                        {configuredPartialFee > 0
                          ? ` Paying in full saves the ${formatPrice(configuredPartialFee)} balance-at-delivery fee.`
                          : ''}
                      </span>
                    </span>
                  </button>

                  <div
                    className={`rounded-xl border bg-white transition-colors ${
                      effectiveChoice === 'partial' && partialCapable
                        ? 'border-plum ring-1 ring-plum'
                        : 'border-border'
                    }`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={effectiveChoice === 'partial'}
                      aria-disabled={!partialCapable}
                      disabled={!partialCapable}
                      onClick={() => selectPaymentChoice('partial')}
                      className="flex w-full items-start gap-3 rounded-xl p-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum disabled:cursor-not-allowed"
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${
                          effectiveChoice === 'partial' && partialCapable
                            ? 'border-plum'
                            : 'border-muted-foreground/50'
                        } ${!partialCapable ? 'opacity-40' : ''}`}
                      >
                        {effectiveChoice === 'partial' && partialCapable && (
                          <span className="h-2 w-2 rounded-full bg-plum" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`text-sm font-bold ${
                              partialCapable ? 'text-foreground' : 'text-muted-foreground'
                            }`}
                          >
                            Pay part now + rest at delivery
                          </span>
                          <span className="rounded-full bg-blush-soft px-2.5 py-0.5 text-[10px] font-semibold text-plum">
                            {partialCapable
                              ? `${formatPrice(partialMinAdvance)} now`
                              : 'Not available'}
                          </span>
                        </span>
                        <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                          {partialCapable ? (
                            <>
                              Pay{' '}
                              <strong className="font-semibold text-foreground">
                                {formatPrice(partialMinAdvance)}
                              </strong>{' '}
                              now and the rest directly at delivery (cash, UPI or bank transfer).
                              No courier COD.
                              {configuredPartialFee > 0
                                ? ` Includes a ${formatPrice(configuredPartialFee)} balance-at-delivery fee.`
                                : ''}
                            </>
                          ) : (
                            'Pay the full amount now. Partial payment is not available for this order.'
                          )}
                        </span>
                      </span>
                    </button>

                    {effectiveChoice === 'partial' && partialCapable && (
                      <div className="border-t border-border px-3.5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <label
                            htmlFor="online-advance-amt"
                            className="text-xs font-semibold text-foreground"
                          >
                            Pay online now (₹)
                          </label>
                          <input
                            id="online-advance-amt"
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            value={requestedOnlineAmount}
                            onChange={(e) =>
                              setRequestedOnlineAmount(e.target.value.replace(/\D/g, ''))
                            }
                            onBlur={() => {
                              const n = Number(requestedOnlineAmount)
                              const fallback = partialMinAdvance
                              const clamped = Math.min(
                                partialMaxAdvance,
                                Math.max(
                                  partialMinAdvance,
                                  Number.isFinite(n) && requestedOnlineAmount !== ''
                                    ? Math.round(n)
                                    : fallback,
                                ),
                              )
                              setRequestedOnlineAmount(String(clamped))
                            }}
                            className="h-9 w-28 border border-border bg-white px-2.5 text-right text-sm font-semibold text-foreground outline-none focus:border-foreground"
                          />
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Pay between {formatPrice(partialMinAdvance)} and{' '}
                          {formatPrice(partialMaxAdvance)} now.
                        </p>
                        <div className="mt-2.5 flex items-center justify-between rounded-lg bg-blush-soft px-3 py-2 text-xs">
                          <span className="font-medium text-foreground">
                            Balance due at delivery
                          </span>
                          <strong className="text-sm font-bold text-plum">
                            {formatPrice(dueAtDelivery)}
                          </strong>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  {effectiveChoice === 'partial'
                    ? 'Crafting starts after your online advance is verified. Pay the balance directly to Bloom Blossom when your order is handed over.'
                    : 'Crafting starts after full payment is verified. No courier COD is offered.'}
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
                {effectiveChoice === 'partial'
                  ? 'Courier COD is not offered. Crafting begins once your online advance is verified; settle the remaining balance directly with Bloom Blossom at handover (cash, direct UPI, or bank transfer).'
                  : 'Courier COD is not offered. Crafting begins once your full payment is verified.'}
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
                `Pay ${formatPrice(onlinePayable)} Now`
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
          mode={session && !isVerified ? 'verify-phone' : 'login'}
          onClose={() => {
            setAuthModalOpen(false)
            setPendingSubmitOnAuth(false)
          }}
          onSuccess={(info) => {
            const nextVerified = info?.phoneVerified === true
            const nextComplete = info?.isProfileComplete === true
            if (nextVerified) setVerifiedOverride({ uid: sessionUidKey, value: true })
            if (nextComplete) setProfileOverride({ uid: sessionUidKey, value: true })
            setAuthModalOpen(false)
            const shouldSubmit = pendingSubmitOnAuth
            setPendingSubmitOnAuth(false)
            if (onRefresh) onRefresh()
            else router.refresh()
            void apiFetch('/api/account/overview')
              .then((r) => (r.ok ? r.json() : null))
              .then((ov: { profile?: { name?: string; addresses?: SavedAddress[] } } | null) => {
                if (!ov?.profile) return
                const firstAddr = ov.profile.addresses?.[0]
                setFormData((prev) => ({
                  ...prev,
                  name: prev.name.trim() ? prev.name : ov.profile?.name || prev.name,
                  address: prev.address.trim() ? prev.address : firstAddr?.address || prev.address,
                  addressLine2: prev.addressLine2.trim() ? prev.addressLine2 : firstAddr?.addressLine2 || prev.addressLine2,
                  city: prev.city.trim() && prev.address.trim() ? prev.city : firstAddr?.city || prev.city,
                  pincode: prev.pincode.trim() ? prev.pincode : firstAddr?.pincode || prev.pincode,
                  deliveryInstructions: prev.deliveryInstructions.trim()
                    ? prev.deliveryInstructions
                    : firstAddr?.deliveryInstructions || prev.deliveryInstructions,
                }))
              })
              .catch(() => null)
            if (shouldSubmit && nextVerified && nextComplete) {
              void handlePlaceOrder(true)
            } else if (shouldSubmit && !nextVerified) {
              toast.info('Please verify your mobile number via OTP to complete checkout.')
            }
          }}
        />
      )}
    </>
  )
}
