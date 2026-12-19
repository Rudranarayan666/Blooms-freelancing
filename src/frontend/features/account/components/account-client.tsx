'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import {
  CheckCircle2,
  ExternalLink,
  Heart,
  Loader2,
  LogOut,
  MapPin,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  Truck,
} from 'lucide-react'
import type { CustomerSession } from '@/shared/types/auth'
import type { Order } from '@/shared/types/order'
import type { Product } from '@/shared/types/catalog'
import type { SavedAddress } from '@/shared/types/commerce'
import { Checkbox } from '@/frontend/components/ui/checkbox'
import { buildCustomHamperLineId, useCart } from '@/frontend/features/cart/cart-context'
import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { useWishlist } from '@/frontend/features/wishlist/wishlist-context'
import { formatPrice, isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { loadRazorpayScript, type RazorpayConstructor } from '@/frontend/lib/razorpay-client'
import { apiFetch } from '@/frontend/lib/api-client'
import { whatsappLink } from '@/shared/config/site'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { toast } from 'sonner'

const AuthModal = dynamic(
  () => import('@/frontend/features/auth/components/auth-modal').then((m) => m.AuthModal),
  { ssr: false },
)

const STATUS_LABELS: Record<string, { label: string; style: string }> = {
  pending: { label: 'Awaiting Prepaid Confirmation', style: 'bg-blush text-plum' },
  confirmed: { label: 'Payment Confirmed', style: 'bg-emerald-50 text-emerald-800' },
  preparing: { label: 'Handcrafting in Studio', style: 'bg-amber-50 text-amber-800' },
  'ready-for-dispatch': { label: 'Ready for Dispatch', style: 'bg-indigo-50 text-indigo-800' },
  'out-for-delivery': { label: 'Out for Delivery', style: 'bg-blue-50 text-blue-800' },
  delivered: { label: 'Delivered', style: 'bg-zinc-100 text-foreground' },
  cancelled: { label: 'Cancelled', style: 'bg-red-50 text-red-700' },
  refunded: { label: 'Refunded', style: 'bg-zinc-100 text-muted-foreground' },
  'sent-via-whatsapp': { label: 'Requested via WhatsApp', style: 'bg-emerald-50 text-emerald-800' },
}

export function AccountClient({
  session,
  initialName = '',
  isProfileComplete = true,
  lastLoginAt,
  orders,
  initialAddresses,
  catalogProducts,
  highlightedOrderNumber,
  studioPhone,
  authParam,
  authErrorParam,
  onRefresh,
}: {
  session: CustomerSession | null
  initialName?: string
  isProfileComplete?: boolean
  lastLoginAt?: string
  orders: Order[]
  initialAddresses: SavedAddress[]
  catalogProducts: Product[]
  highlightedOrderNumber?: string
  studioPhone?: string
  authParam?: string
  authErrorParam?: string
  onRefresh?: () => void
}) {
  const router = useRouter()
  const triggerRefresh = () => (onRefresh ? onRefresh() : router.refresh())
  const { addItem, open: openCart, clear: clearCart } = useCart()
  const { count: wishlistCount, open: openWishlist } = useWishlist()
  const [authOpen, setAuthOpen] = useState(
    authParam === 'google-link' || authParam === 'complete-profile',
  )
  const [authStep, setAuthStep] = useState<'phone' | 'profile'>(
    authParam === 'complete-profile' ? 'profile' : 'phone',
  )
  const [authMode, setAuthMode] = useState<'login' | 'verify-phone' | 'change-phone'>('login')
  const [signingOut, setSigningOut] = useState(false)
  const [signingOutAll, setSigningOutAll] = useState(false)

  useEffect(() => {
    if (authParam) {
      const cleanUrl = new URL(window.location.href)
      cleanUrl.searchParams.delete('auth')
      window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search)
    }
  }, [authParam])

  useEffect(() => {
    if (authErrorParam) {
      toast.error(authErrorParam)
      const cleanUrl = new URL(window.location.href)
      cleanUrl.searchParams.delete('authError')
      window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search)
    }
  }, [authErrorParam])

  const [name, setName] = useState(initialName)
  const [addresses, setAddresses] = useState<SavedAddress[]>(initialAddresses)
  const [savingProfile, setSavingProfile] = useState(false)
  const [addingAddr, setAddingAddr] = useState(false)
  const [newAddr, setNewAddr] = useState({
    label: 'Home',
    address: '',
    addressLine2: '',
    city: 'Thane',
    pincode: '',
    deliveryInstructions: '',
  })
  const [confirmDeleteData, setConfirmDeleteData] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [unsubscribing, setUnsubscribing] = useState(false)
  const [trackingByOrder, setTrackingByOrder] = useState<
    Record<
      string,
      {
        loading?: boolean
        trackingStatus?: string
        courierName?: string
        awbCode?: string
        trackingUrl?: string
        etd?: string
        activities?: Array<{ date: string; status: string; activity: string; location: string }>
        message?: string
      }
    >
  >({})

  async function handleCheckTracking(orderNumber: string) {
    setTrackingByOrder((prev) => ({
      ...prev,
      [orderNumber]: { ...(prev[orderNumber] || {}), loading: true },
    }))
    try {
      const res = await apiFetch(`/api/orders/${encodeURIComponent(orderNumber)}/track`)
      const body = (await res.json().catch(() => null)) as {
        error?: string
        trackingStatus?: string
        courierName?: string
        awbCode?: string
        trackingUrl?: string
        etd?: string
        activities?: Array<{ date: string; status: string; activity: string; location: string }>
        message?: string
      } | null
      if (!res.ok || !body) {
        toast.error(body?.error || 'Unable to load tracking updates.')
        setTrackingByOrder((prev) => ({
          ...prev,
          [orderNumber]: { ...(prev[orderNumber] || {}), loading: false },
        }))
        return
      }
      setTrackingByOrder((prev) => ({
        ...prev,
        [orderNumber]: {
          loading: false,
          trackingStatus: body.trackingStatus,
          courierName: body.courierName,
          awbCode: body.awbCode,
          trackingUrl: body.trackingUrl,
          etd: body.etd,
          activities: body.activities ?? [],
          message: body.message,
        },
      }))
      if (body.message) toast.info(body.message)
      else toast.success('Order tracking refreshed.')
    } catch {
      toast.error('We could not reach our tracking partner right now. Please try again in a moment.')
      setTrackingByOrder((prev) => ({
        ...prev,
        [orderNumber]: { ...(prev[orderNumber] || {}), loading: false },
      }))
    }
  }

  const [subBusyOrder, setSubBusyOrder] = useState<string | null>(null)
  const [subApprovedOrders, setSubApprovedOrders] = useState<Record<string, boolean>>({})
  const [payingOrder, setPayingOrder] = useState<string | null>(null)

  async function handleRetryRazorpay(order: Order) {
    setPayingOrder(order.orderNumber)
    try {
      const sdkLoaded = await loadRazorpayScript()
      if (!sdkLoaded) {
        toast.error('Could not load Razorpay checkout. Please try again.')
        return
      }
      const res = await apiFetch('/api/payments/razorpay/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber: order.orderNumber }),
      })
      const body = (await res.json().catch(() => null)) as {
        error?: string
        razorpay?: {
          keyId: string
          orderId: string
          amountPaise: number
          currency: string
        }
      } | null
      if (!res.ok || !body?.razorpay?.orderId) {
        toast.error(body?.error || 'Could not initiate online payment right now.')
        return
      }
      const RazorpayCtor = (window as unknown as { Razorpay: RazorpayConstructor }).Razorpay
      const rzp = new RazorpayCtor({
        key: body.razorpay.keyId,
        amount: body.razorpay.amountPaise,
        currency: body.razorpay.currency,
        name: 'Bloom Blossom',
        description: `Order #${order.orderNumber}`,
        order_id: body.razorpay.orderId,
        prefill: {
          name: order.customer?.name || name || undefined,
          contact: session?.phone ?? undefined,
        },
        theme: { color: '#121212' },
        handler: async (paymentResp) => {
          try {
            const verifyRes = await apiFetch('/api/payments/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderNumber: order.orderNumber,
                ...paymentResp,
              }),
            })
            const verifyBody = (await verifyRes.json().catch(() => null)) as { error?: string } | null
            if (verifyRes.ok) {
              toast.success('Payment verified and order confirmed!')
              triggerRefresh()
            } else {
              toast.error(verifyBody?.error || 'Payment verification pending. Refreshing status...')
              triggerRefresh()
            }
          } catch {
            toast.error('Could not confirm payment status right now. Refreshing your order...')
          } finally {
            setPayingOrder(null)
          }
        },
        modal: {
          ondismiss: () => {
            setPayingOrder(null)
            toast.info('Payment paused. Your reserved order stays saved here whenever you are ready.')
          },
        },
      })
      rzp.open()
    } catch {
      setPayingOrder(null)
      toast.error('Unable to start online payment right now.')
    }
  }

  async function handleSubstitutionDecision(orderNumber: string, approved: boolean) {
    setSubBusyOrder(orderNumber)
    try {
      const res = await apiFetch(`/api/orders/${encodeURIComponent(orderNumber)}/substitution`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approved,
          note: approved ? 'Customer approved studio substitution online' : 'Customer requested studio callback before substituting',
        }),
      })
      const body = (await res.json().catch(() => null)) as { error?: string } | null
      if (!res.ok) {
        toast.error(body?.error || 'Could not record substitution decision.')
        return
      }
      setSubApprovedOrders((prev) => ({ ...prev, [orderNumber]: approved }))
      toast.success(
        approved
          ? 'Preference saved — our florists will go ahead with crafting.'
          : 'Callback requested — our studio will message or call you first.',
      )
      triggerRefresh()
    } catch {
      toast.error('Could not save your preference right now. Please try again.')
    } finally {
      setSubBusyOrder(null)
    }
  }

  const catalogBySlug = new Map(catalogProducts.map((p) => [p.slug, p]))

  function handleReorder(order: Order) {
    let added = 0
    for (const item of order.items) {
      const live = catalogBySlug.get(item.slug)
      if (!live || live.inStock === false) continue

      if (item.itemType === 'custom-hamper' && item.hamperDetails) {
        const liveAddons = (item.hamperDetails.addons ?? [])
          .map((a) => ({ addon: a, liveAddon: catalogBySlug.get(a.slug) }))
          .filter((entry) => entry.liveAddon && entry.liveAddon.inStock !== false)

        const addonsEntries = liveAddons.map(({ addon, liveAddon }) => ({
          slug: liveAddon!.slug,
          qty: addon.quantity,
          name: liveAddon!.name,
          price: liveAddon!.price,
        }))
        const packagingFee = item.hamperDetails.packagingFee ?? 0
        const bundleDiscount = item.hamperDetails.bundleDiscount ?? 0
        const unitPrice = Math.max(
          1,
          live.price +
            addonsEntries.reduce((s, a) => s + a.price * a.qty, 0) +
            packagingFee -
            bundleDiscount,
        )

        addItem(
          {
            lineId: buildCustomHamperLineId({
              baseSlug: live.slug,
              hamperConfigSlug: item.hamperDetails.configSlug,
              addonSlugs: addonsEntries,
              personalisation: item.personalisation,
              substitutionPreference: item.substitutionPreference,
            }),
            slug: live.slug,
            name: `${live.name} (Custom Hamper)`,
            price: unitPrice,
            image: live.images[0] || item.image || DEFAULT_PRODUCT_IMAGE,
            itemType: 'custom-hamper',
            ...(item.hamperDetails.configSlug
              ? { hamperConfigSlug: item.hamperDetails.configSlug }
              : {}),
            addonSlugs: addonsEntries,
            packagingFee,
            bundleDiscount,
            ...(item.personalisation ? { personalisation: item.personalisation } : {}),
            ...(item.substitutionPreference
              ? { substitutionPreference: item.substitutionPreference }
              : {}),
          },
          item.quantity,
        )
        added += 1
        continue
      }

      addItem(
        {
          slug: live.slug,
          name: live.name,
          price: live.price,
          originalPrice: live.originalPrice,
          image: live.images[0] || item.image || DEFAULT_PRODUCT_IMAGE,
        },
        item.quantity,
      )
      added += 1
    }
    if (added === 0) {
      toast.error('Items from that order are currently out of stock.')
      return
    }
    toast.success('Available items added to your cart at current prices.')
    openCart()
  }

  async function persistProfile(nextName: string, nextAddresses: SavedAddress[]) {
    setSavingProfile(true)
    try {
      const res = await apiFetch('/api/account/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nextName, addresses: nextAddresses }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        toast.error(body?.error || 'Could not save account details.')
        return false
      }
      toast.success('Profile & addresses updated.')
      triggerRefresh()
      return true
    } catch {
      toast.error('Could not save your account details right now. Please try again.')
      return false
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleAddAddress(e: React.FormEvent) {
    e.preventDefault()
    if (!newAddr.address.trim() || !/^\d{6}$/.test(newAddr.pincode.trim())) {
      toast.error('Enter a valid address and 6-digit pincode.')
      return
    }
    const next = [newAddr, ...addresses].slice(0, 5)
    const ok = await persistProfile(name || 'Customer', next)
    if (ok) {
      setAddresses(next)
      setAddingAddr(false)
      setNewAddr({
        label: 'Home',
        address: '',
        addressLine2: '',
        city: 'Thane',
        pincode: '',
        deliveryInstructions: '',
      })
    }
  }

  async function handleRemoveAddress(idx: number) {
    const next = addresses.filter((_, i) => i !== idx)
    const ok = await persistProfile(name || 'Customer', next)
    if (ok) setAddresses(next)
  }

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' })
      try { sessionStorage.removeItem('bb_authed') } catch {}
      window.dispatchEvent(new Event('bb-auth-clear'))
      toast.success('Signed out.')
      triggerRefresh()
    } catch {
      toast.error('Could not sign out right now. Please try again.')
    } finally {
      setSigningOut(false)
    }
  }

  async function handleSignOutAllDevices() {
    setSigningOutAll(true)
    try {
      const res = await apiFetch('/api/auth/logout-all', { method: 'POST' })
      if (!res.ok) {
        toast.error('Could not sign out all devices right now.')
        return
      }
      try { sessionStorage.removeItem('bb_authed') } catch {}
      window.dispatchEvent(new Event('bb-auth-clear'))
      toast.success('Signed out from all devices.')
      triggerRefresh()
    } catch {
      toast.error('Could not sign out all devices right now. Please try again.')
    } finally {
      setSigningOutAll(false)
    }
  }

  async function handleUnsubscribeUpdates() {
    if (!session) return
    const contacts = [session.phone, session.email].filter((c): c is string => Boolean(c && c.trim()))
    if (contacts.length === 0) {
      toast.error('No phone number or email linked to your account.')
      return
    }
    setUnsubscribing(true)
    try {
      const results = await Promise.all(
        contacts.map((contact) =>
          apiFetch('/api/newsletter', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ contact }),
          }),
        ),
      )
      if (results.some((r) => !r.ok)) {
        toast.error('Could not update preferences right now. Please try again.')
        return
      }
      toast.success('Unsubscribed from promotional email and WhatsApp updates.')
    } catch {
      toast.error('Could not update preferences right now. Please try again.')
    } finally {
      setUnsubscribing(false)
    }
  }

  async function handleDeleteAccount() {
    if (!confirmDeleteData) {
      toast.error('Please tick the confirmation checkbox first.')
      return
    }
    setDeletingAccount(true)
    try {
      const res = await apiFetch('/api/account/delete', { method: 'DELETE' })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        toast.error(body?.error || 'Could not remove your account details right now.')
        return
      }
      clearCart()
      try { sessionStorage.removeItem('bb_authed') } catch {}
      window.dispatchEvent(new Event('bb-auth-clear'))
      toast.success('Your profile, saved addresses, and personal details have been removed.')
      setConfirmDeleteData(false)
      triggerRefresh()
    } catch {
      toast.error('Could not remove your account right now. Please try again.')
    } finally {
      setDeletingAccount(false)
    }
  }

  if (!session) {
    return (
      <div className="mx-auto max-w-md border border-border bg-white p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-blush-soft text-plum">
          <Package className="h-6 w-6" strokeWidth={1.6} />
        </div>
        <h2 className="mt-4 text-xl font-bold text-foreground">Sign in to view your orders</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Sign in with Google, Email, or Mobile OTP to check your orders, delivery tracking,
          saved addresses, and easy one-click reordering.
        </p>
        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => setAuthOpen(true)}
            className="flex h-11 w-full items-center justify-center rounded-full bg-foreground text-sm font-medium text-white transition-colors hover:bg-black/85"
          >
            Login with Mobile OTP
          </button>
          <button
            type="button"
            onClick={openWishlist}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border text-sm font-medium text-foreground transition-colors hover:border-foreground"
          >
            <Heart className="h-4 w-4 text-sale" /> View Wishlist ({wishlistCount})
          </button>
        </div>

        {authOpen && (
          <AuthModal
            isOpen={authOpen}
            onClose={() => setAuthOpen(false)}
            onSuccess={() => triggerRefresh()}
          />
        )}
      </div>
    )
  }

  const newlyPlaced = highlightedOrderNumber
    ? orders.find((o) => o.orderNumber === highlightedOrderNumber)
    : undefined

  return (
    <div className="space-y-8">
      {newlyPlaced && (
        <div className="border border-plum/30 bg-gradient-to-r from-[#f8dce8] to-[#fdf4f7] p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-plum" />
              <div>
                <h2 className="text-lg font-bold text-plum">
                  Order #{newlyPlaced.orderNumber}{' '}
                  {newlyPlaced.paymentStatus === 'paid' ? 'Confirmed & Paid!' : 'Reserved!'}
                </h2>
                <p className="mt-1 text-sm text-foreground/85">
                  {newlyPlaced.paymentStatus === 'paid'
                    ? newlyPlaced.isPartialPaymentOrder && (newlyPlaced.outstandingBalance ?? 0) > 0
                      ? `Thank you! Your advance of ${formatPrice(newlyPlaced.onlinePaidAmount ?? newlyPlaced.onlineAdvanceExpected ?? 0)} is confirmed. Remaining ${formatPrice(newlyPlaced.outstandingBalance ?? 0)} is payable direct to Bloom Blossom.`
                      : 'Thank you! Our Thane studio has received your prepaid payment and will craft your order shortly.'
                    : newlyPlaced.paymentMethod === 'razorpay'
                      ? 'Your order is reserved. Complete your online payment via Razorpay below to confirm crafting and delivery.'
                      : 'Because Bloom Blossom crafts prepaid orders only, message your order number on WhatsApp to confirm delivery slot & UPI payment.'}
                </p>
              </div>
            </div>
            {newlyPlaced.paymentStatus !== 'paid' && newlyPlaced.status === 'pending' && (
              newlyPlaced.paymentMethod === 'razorpay' ? (
                <button
                  type="button"
                  disabled={payingOrder === newlyPlaced.orderNumber}
                  onClick={() => void handleRetryRazorpay(newlyPlaced)}
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-foreground px-5 text-sm font-medium text-white shadow-sm hover:bg-black/85 disabled:opacity-60"
                >
                  {payingOrder === newlyPlaced.orderNumber && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  Complete Online Payment (
                  {formatPrice(newlyPlaced.onlineAdvanceExpected ?? newlyPlaced.totalAmount ?? newlyPlaced.subtotal)}
                  )
                </button>
              ) : (
                <a
                  href={whatsappLink(
                    `Hi Bloom Blossom! I placed prepaid order #${newlyPlaced.orderNumber} (${formatPrice(newlyPlaced.totalAmount ?? newlyPlaced.subtotal)}). Please share UPI payment details and confirm delivery.`,
                    studioPhone,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-whatsapp px-5 text-sm font-medium text-white shadow-sm"
                >
                  <WhatsAppIcon className="h-4 w-4" /> Complete Prepaid UPI on WhatsApp
                </a>
              )
            )}
          </div>
        </div>
      )}

      {/* Account Header & Name Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-border bg-white p-5">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {session.phoneVerified ? 'Verified mobile' : 'Signed in account'}
            </p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <p className="text-base font-bold text-foreground">
                {session.phoneVerified
                  ? session.phone || session.name || 'Verified Customer'
                  : session.email || session.name || 'Signed in Customer'}
              </p>
              {session.phoneVerified ? (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('change-phone')
                    setAuthStep('phone')
                    setAuthOpen(true)
                  }}
                  className="text-xs font-semibold text-plum underline hover:text-foreground"
                >
                  Change number
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('verify-phone')
                    setAuthStep('phone')
                    setAuthOpen(true)
                  }}
                  className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-200"
                >
                  Verify mobile
                </button>
              )}
            </div>
            {session.phoneVerified && session.email && (
              <p className="mt-0.5 text-xs text-muted-foreground">{session.email}</p>
            )}
            {lastLoginAt && (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Last login: {new Date(lastLoginAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim()) persistProfile(name.trim(), addresses)
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              aria-label="Customer name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="h-9 w-40 border border-border px-2.5 text-xs outline-none focus:border-foreground"
            />
            <button
              type="submit"
              disabled={savingProfile || !name.trim()}
              className="h-9 rounded-full border border-foreground px-3.5 text-xs font-medium text-foreground hover:bg-foreground hover:text-white disabled:opacity-50"
            >
              Save name
            </button>
          </form>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openWishlist}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-medium text-foreground hover:border-foreground"
          >
            <Heart className="h-3.5 w-3.5 text-sale" /> Wishlist ({wishlistCount})
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut || signingOutAll}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-medium text-muted-foreground hover:border-foreground hover:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
          <button
            type="button"
            onClick={handleSignOutAllDevices}
            disabled={signingOut || signingOutAll}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-medium text-muted-foreground hover:border-red-400 hover:text-red-700"
          >
            {signingOutAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
            Log out all devices
          </button>
        </div>
      </div>

      {!session.phoneVerified && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <span>
            <strong>Verify your mobile number once:</strong> Complete a one-time OTP verification before checkout. You won&apos;t be asked again unless you change your number.
          </span>
          <button
            type="button"
            onClick={() => {
              setAuthMode('verify-phone')
              setAuthStep('phone')
              setAuthOpen(true)
            }}
            className="rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-white hover:bg-black/85"
          >
            Verify Mobile
          </button>
        </div>
      )}

      {!isProfileComplete && session.phoneVerified && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <span>
            <strong>Complete your profile:</strong> Add your name and default delivery address before placing orders.
          </span>
          <button
            type="button"
            onClick={() => {
              setAuthMode('login')
              setAuthStep('profile')
              setAuthOpen(true)
            }}
            className="rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-white hover:bg-black/85"
          >
            Complete Details
          </button>
        </div>
      )}

      {authOpen && (
        <AuthModal
          isOpen={authOpen}
          initialStep={authStep}
          mode={authMode}
          onClose={() => {
            setAuthOpen(false)
            setAuthStep('phone')
            setAuthMode('login')
          }}
          onSuccess={() => triggerRefresh()}
        />
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Orders List */}
        <div className="space-y-4 lg:col-span-8">
          <h2 className="text-xl font-normal tracking-tight text-foreground">
            Order History ({orders.length})
          </h2>

          {orders.length === 0 ? (
            <div className="border border-border bg-white p-8 text-center">
              <p className="text-sm text-muted-foreground">
                You haven&apos;t placed an order yet with this account.
              </p>
              <Link
                href="/shop"
                className="mt-4 inline-flex rounded-full bg-foreground px-6 py-2.5 text-xs font-medium text-white"
              >
                Explore Bouquets &amp; Hampers
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => {
                const badge = STATUS_LABELS[order.status] ?? {
                  label: order.status,
                  style: 'bg-zinc-100 text-foreground',
                }
                const dateLabel = new Date(order.createdAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })

                return (
                  <article key={order.orderNumber} className="border border-border bg-white p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                      <div>
                        <span className="text-sm font-bold text-foreground">
                          Order #{order.orderNumber}
                        </span>
                        <span className="ml-2 text-xs text-muted-foreground">{dateLabel}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            order.paymentStatus === 'paid'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-zinc-100 text-muted-foreground'
                          }`}
                        >
                          {order.paymentStatus === 'paid' ? 'Paid' : 'Payment Pending'}
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-[11px] font-semibold ${badge.style}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                    </div>

                    <ul className="mt-4 space-y-3">
                      {order.items.map((item, idx) => (
                        <li key={`${item.slug}-${idx}`} className="flex items-center gap-3">
                          <div className="relative h-14 w-14 shrink-0 overflow-hidden border border-border bg-blush-soft">
                            <Image
                              src={item.image || DEFAULT_PRODUCT_IMAGE}
                              alt={item.name}
                              fill
                              unoptimized={isUnoptimizedImageSrc(item.image)}
                              sizes="56px"
                              className="object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-foreground">
                              {item.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Qty: {item.quantity} · {formatPrice(item.price)}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>

                    {order.customer?.address && (
                      <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-plum" />
                        <span>
                          {order.customer.address}
                          {order.customer.city ? `, ${order.customer.city}` : ''}
                          {order.customer.pincode ? ` – ${order.customer.pincode}` : ''}
                        </span>
                      </p>
                    )}

                    {order.customer?.notes && (
                      <p className="mt-3 bg-blush-soft px-3 py-2 text-xs text-foreground/85">
                        <span className="font-semibold">Notes: </span>
                        {order.customer.notes
                          .replace(/\[Substitution:\s*/gi, '')
                          .replace(/\]/g, '')}
                      </p>
                    )}

                    {order.substitutionRecord?.note && (
                      <div className="mt-2 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
                        <p>
                          <span className="font-semibold">Studio update: </span>
                          {order.substitutionRecord.note}
                        </p>
                        {order.substitutionRecord.requested &&
                          order.substitutionRecord.customerApproved === undefined &&
                          subApprovedOrders[order.orderNumber] === undefined && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={subBusyOrder === order.orderNumber}
                                onClick={() => handleSubstitutionDecision(order.orderNumber, true)}
                                className="rounded-full bg-emerald-700 px-3 py-1 text-[11px] font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                              >
                                Approve Substitution
                              </button>
                              <button
                                type="button"
                                disabled={subBusyOrder === order.orderNumber}
                                onClick={() => handleSubstitutionDecision(order.orderNumber, false)}
                                className="rounded-full border border-amber-700 bg-white px-3 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                              >
                                Ask Studio to Call Me
                              </button>
                            </div>
                          )}
                      </div>
                    )}

                    {(order.trackingUrl || order.awbCode || (order.shipmentStatus && order.shipmentStatus !== 'not-created') || trackingByOrder[order.orderNumber]) && (
                      <div className="mt-3 space-y-2 border border-blue-200 bg-blue-50/70 px-3 py-2.5 text-xs text-blue-950">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Truck className="h-3.5 w-3.5 text-blue-800" />
                            <span className="font-semibold">
                              {trackingByOrder[order.orderNumber]?.courierName || order.courierName || 'Courier Dispatch'}
                            </span>
                            {(trackingByOrder[order.orderNumber]?.awbCode || order.awbCode) && (
                              <span>· AWB: {trackingByOrder[order.orderNumber]?.awbCode || order.awbCode}</span>
                            )}
                            {(trackingByOrder[order.orderNumber]?.trackingStatus || (order.shipmentStatus && order.shipmentStatus !== 'not-created' ? order.shipmentStatus : undefined)) && (
                              <span className="rounded bg-white px-2 py-0.5 font-semibold text-blue-900">
                                {trackingByOrder[order.orderNumber]?.trackingStatus || order.shipmentStatus}
                              </span>
                            )}
                          </div>
                          {(trackingByOrder[order.orderNumber]?.trackingUrl || order.trackingUrl) && (
                            <a
                              href={trackingByOrder[order.orderNumber]?.trackingUrl || order.trackingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-bold underline"
                            >
                              Track shipment <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        {trackingByOrder[order.orderNumber]?.etd && (
                          <p className="text-[11px] text-blue-900">
                            Estimated delivery: {trackingByOrder[order.orderNumber]?.etd}
                          </p>
                        )}
                        {trackingByOrder[order.orderNumber]?.activities &&
                          trackingByOrder[order.orderNumber]!.activities!.length > 0 && (
                            <ul className="space-y-1 border-t border-blue-200 pt-2 text-[11px]">
                              {trackingByOrder[order.orderNumber]!.activities!.slice(0, 4).map((act, idx) => (
                                <li key={idx} className="flex flex-wrap justify-between gap-2">
                                  <span>
                                    <strong>{act.status || act.activity}</strong>
                                    {act.location ? ` · ${act.location}` : ''}
                                  </span>
                                  <span className="text-blue-800">{act.date}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                      </div>
                    )}

                    {/* Lightweight order progress indicator */}
                    {order.status !== 'cancelled' && order.status !== 'refunded' && (
                      <div className="mt-3 grid grid-cols-4 gap-1 text-center text-[10px] font-medium text-muted-foreground">
                        {[
                          {
                            key: 'confirmed',
                            label: 'Confirmed',
                            active:
                              order.paymentStatus === 'paid' ||
                              ['confirmed', 'preparing', 'ready-for-dispatch', 'out-for-delivery', 'delivered'].includes(
                                order.status,
                              ),
                          },
                          {
                            key: 'preparing',
                            label: 'Crafting',
                            active: [
                              'preparing',
                              'ready-for-dispatch',
                              'out-for-delivery',
                              'delivered',
                            ].includes(order.status),
                          },
                          {
                            key: 'out-for-delivery',
                            label: 'Dispatched',
                            active: ['out-for-delivery', 'delivered'].includes(order.status),
                          },
                          { key: 'delivered', label: 'Delivered', active: order.status === 'delivered' },
                        ].map((step) => (
                          <div
                            key={step.key}
                            className={`rounded py-1 ${
                              step.active
                                ? 'bg-blush text-plum font-semibold'
                                : 'bg-zinc-100 text-muted-foreground'
                            }`}
                          >
                            {step.label}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
                      <div className="text-sm">
                        <span className="text-muted-foreground">Total: </span>
                        <span className="font-bold text-sale">
                          {formatPrice(order.totalAmount ?? order.subtotal)}
                        </span>
                        {Boolean(order.shippingFee && order.shippingFee > 0) && (
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            (incl. {formatPrice(order.shippingFee!)} shipping)
                          </span>
                        )}
                        {order.isPartialPaymentOrder && (
                          <div className="mt-1 space-y-0.5 text-xs text-foreground">
                            <p>
                              Online advance paid via Razorpay:{' '}
                              <strong>{formatPrice(order.onlinePaidAmount ?? 0)}</strong>
                              {(order.offlineCollectedAmount ?? 0) > 0 && (
                                <span className="ml-2 text-emerald-700">
                                  · Direct balance received:{' '}
                                  {formatPrice(order.offlineCollectedAmount ?? 0)}
                                </span>
                              )}
                            </p>
                            <p className="text-plum">
                              {(order.outstandingBalance ?? 0) > 0 ? (
                                <>
                                  Remaining balance to pay directly to Bloom Blossom:{' '}
                                  <strong>{formatPrice(order.outstandingBalance ?? 0)}</strong>
                                </>
                              ) : (
                                <span className="font-semibold text-emerald-700">
                                  Balance Settled in Full
                                </span>
                              )}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {order.paymentMethod === 'razorpay' &&
                          order.paymentStatus !== 'paid' &&
                          order.paymentLedgerStatus !== 'PARTIALLY_PAID' &&
                          order.paymentLedgerStatus !== 'PAID' &&
                          order.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => void handleRetryRazorpay(order)}
                              disabled={payingOrder === order.orderNumber}
                              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-xs font-medium text-white hover:bg-black/85 disabled:opacity-60"
                            >
                              {payingOrder === order.orderNumber && (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              )}
                              Pay Now
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => handleCheckTracking(order.orderNumber)}
                          disabled={Boolean(trackingByOrder[order.orderNumber]?.loading)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-xs font-medium text-foreground hover:border-foreground disabled:opacity-60"
                        >
                          {trackingByOrder[order.orderNumber]?.loading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Truck className="h-3.5 w-3.5 text-plum" />
                          )}
                          Track Order
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReorder(order)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-foreground px-4 text-xs font-medium text-foreground transition-colors hover:bg-foreground hover:text-white"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Reorder
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-xs font-medium text-foreground hover:border-foreground"
                        >
                          <Printer className="h-3.5 w-3.5" /> Print
                        </button>
                        <a
                          href={whatsappLink(
                            `Hi Bloom Blossom! Checking status for Order #${order.orderNumber}.`,
                            studioPhone,
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-medium text-foreground hover:border-foreground"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5 text-whatsapp" /> Status Help
                        </a>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>

        {/* Saved Addresses */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-normal tracking-tight text-foreground">
              Saved Addresses
            </h2>
            <button
              type="button"
              onClick={() => setAddingAddr((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-plum hover:underline"
            >
              <Plus className="h-3.5 w-3.5" /> {addingAddr ? 'Cancel' : 'Add'}
            </button>
          </div>

          {addingAddr && (
            <form onSubmit={handleAddAddress} className="space-y-2.5 border border-border bg-white p-4">
              <input
                type="text"
                aria-label="Address label"
                value={newAddr.label}
                onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })}
                placeholder="Label (Home / Work)"
                className="h-9 w-full border border-border px-2.5 text-xs outline-none focus:border-foreground"
              />
              <input
                type="text"
                aria-label="Street, building, and landmark"
                required
                value={newAddr.address}
                onChange={(e) => setNewAddr({ ...newAddr, address: e.target.value })}
                placeholder="Street, building, landmark *"
                className="h-9 w-full border border-border px-2.5 text-xs outline-none focus:border-foreground"
              />
              <input
                type="text"
                aria-label="Apartment or wing"
                value={newAddr.addressLine2}
                onChange={(e) => setNewAddr({ ...newAddr, addressLine2: e.target.value })}
                placeholder="Apartment / Floor / Wing (optional)"
                className="h-9 w-full border border-border px-2.5 text-xs outline-none focus:border-foreground"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  aria-label="City"
                  required
                  value={newAddr.city}
                  onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })}
                  placeholder="City *"
                  className="h-9 w-full border border-border px-2.5 text-xs outline-none focus:border-foreground"
                />
                <input
                  type="text"
                  aria-label="6-digit Pincode"
                  required
                  maxLength={6}
                  inputMode="numeric"
                  value={newAddr.pincode}
                  onChange={(e) =>
                    setNewAddr({ ...newAddr, pincode: e.target.value.replace(/\D/g, '') })
                  }
                  placeholder="6-digit Pincode *"
                  className="h-9 w-full border border-border px-2.5 text-xs outline-none focus:border-foreground"
                />
              </div>
              <input
                type="text"
                aria-label="Delivery instructions"
                value={newAddr.deliveryInstructions}
                onChange={(e) => setNewAddr({ ...newAddr, deliveryInstructions: e.target.value })}
                placeholder="Delivery instructions (optional)"
                className="h-9 w-full border border-border px-2.5 text-xs outline-none focus:border-foreground"
              />
              <button
                type="submit"
                disabled={savingProfile}
                className="h-9 w-full rounded-full bg-foreground text-xs font-medium text-white"
              >
                Save Address
              </button>
            </form>
          )}

          {addresses.length === 0 ? (
            <div className="border border-border bg-white p-5 text-xs text-muted-foreground">
              No saved addresses yet. Add one above or place an order to save automatically.
            </div>
          ) : (
            <div className="space-y-3">
              {addresses.map((addr, idx) => (
                <div
                  key={`${addr.pincode}-${idx}`}
                  className="flex items-start justify-between gap-2 border border-border bg-white p-4"
                >
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
                    <div className="text-xs leading-relaxed text-foreground/85">
                      <p className="font-bold text-foreground">{addr.label || 'Delivery Address'}</p>
                      <p className="mt-1">{addr.address}</p>
                      {addr.addressLine2 && <p>{addr.addressLine2}</p>}
                      <p>
                        {addr.city} — {addr.pincode}
                      </p>
                      {addr.deliveryInstructions && (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Note: {addr.deliveryInstructions}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete saved address"
                    onClick={() => handleRemoveAddress(idx)}
                    className="p-1 text-muted-foreground hover:text-sale"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Privacy & Personal Data Deletion (DPDP Right to Erasure) */}
          <div className="border border-border bg-white p-5">
            <h3 className="text-sm font-bold text-foreground">Privacy &amp; Delete My Data</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Remove your saved delivery addresses, profile name, and personal identifiers from
              Bloom Blossom records.
            </p>
            <div className="mt-3">
              <Checkbox
                id="delete-account-confirm"
                checked={confirmDeleteData}
                onCheckedChange={setConfirmDeleteData}
              >
                I understand this permanently removes my saved profile, addresses, and personal
                contact details from past orders.
              </Checkbox>
            </div>
            <button
              type="button"
              disabled={!confirmDeleteData || deletingAccount}
              onClick={() => void handleDeleteAccount()}
              className="mt-3 flex h-10 w-full items-center justify-center rounded-full border border-destructive px-4 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {deletingAccount ? 'Deleting Account Data...' : 'Delete My Account & Data'}
            </button>
            <div className="mt-4 border-t border-border/70 pt-3.5">
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                No longer want festive drop or newsletter updates?
              </p>
              <button
                type="button"
                disabled={unsubscribing}
                onClick={() => void handleUnsubscribeUpdates()}
                className="mt-2 flex h-9 w-full items-center justify-center rounded-full border border-border px-4 text-xs font-medium text-foreground transition-colors hover:border-foreground disabled:opacity-50"
              >
                {unsubscribing ? 'Updating...' : 'Unsubscribe from Updates'}
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
