'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { CheckCircle2, Heart, LogOut, MapPin, Package, RefreshCw } from 'lucide-react'
import type { CustomerSession } from '@/shared/types/auth'
import type { Order } from '@/shared/types/order'
import type { Product } from '@/shared/types/catalog'
import type { SavedAddress } from '@/backend/orders/order-service'
import { useCart } from '@/frontend/features/cart/cart-context'
import { useWishlist } from '@/frontend/features/wishlist/wishlist-context'
import { formatPrice } from '@/frontend/lib/format'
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
  'out-for-delivery': { label: 'Out for Delivery', style: 'bg-blue-50 text-blue-800' },
  delivered: { label: 'Delivered', style: 'bg-zinc-100 text-foreground' },
  cancelled: { label: 'Cancelled', style: 'bg-red-50 text-red-700' },
  'sent-via-whatsapp': { label: 'Requested via WhatsApp', style: 'bg-emerald-50 text-emerald-800' },
}

export function AccountClient({
  session,
  orders,
  savedAddresses,
  catalogProducts,
  highlightedOrderNumber,
}: {
  session: CustomerSession | null
  orders: Order[]
  savedAddresses: SavedAddress[]
  catalogProducts: Product[]
  highlightedOrderNumber?: string
}) {
  const router = useRouter()
  const { addItem, open: openCart } = useCart()
  const { count: wishlistCount, open: openWishlist } = useWishlist()
  const [authOpen, setAuthOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  const catalogBySlug = new Map(catalogProducts.map((p) => [p.slug, p]))

  function handleReorder(order: Order) {
    let added = 0
    for (const item of order.items) {
      const live = catalogBySlug.get(item.slug)
      if (!live || live.inStock === false) continue
      addItem(
        {
          slug: live.slug,
          name: live.name,
          price: live.price,
          image: live.images[0] || item.image || '/products/red-rose-bouquet.png',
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

  async function handleSignOut() {
    setSigningOut(true)
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
      toast.success('Signed out.')
      router.refresh()
    } finally {
      setSigningOut(false)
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
          Verify your 10-digit mobile number via OTP to inspect your order history, prepaid
          payment status, saved delivery addresses, and one-click reordering.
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
            onSuccess={() => router.refresh()}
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
      {/* Newly placed prepaid confirmation banner */}
      {newlyPlaced && (
        <div className="border border-plum/30 bg-gradient-to-r from-[#f8dce8] to-[#fdf4f7] p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-plum" />
              <div>
                <h2 className="text-lg font-bold text-plum">
                  Order #{newlyPlaced.orderNumber} Reserved!
                </h2>
                <p className="mt-1 text-sm text-foreground/85">
                  Because Bloom Blossom crafts prepaid orders only, send your order number on
                  WhatsApp to confirm delivery slot &amp; UPI payment with our Thane studio.
                </p>
              </div>
            </div>
            <a
              href={whatsappLink(
                `Hi Bloom Blossom! I just placed prepaid order #${newlyPlaced.orderNumber} (${formatPrice(newlyPlaced.subtotal)}). Please share UPI payment details and confirm delivery.`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-whatsapp px-5 text-sm font-medium text-white shadow-sm"
            >
              <WhatsAppIcon className="h-4 w-4" /> Complete Prepaid UPI on WhatsApp
            </a>
          </div>
        </div>
      )}

      {/* Account Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-border bg-white p-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Signed in mobile
          </p>
          <p className="mt-0.5 text-base font-bold text-foreground">
            {session.phone || session.uid}
          </p>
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
            disabled={signingOut}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border px-4 text-xs font-medium text-muted-foreground hover:border-foreground hover:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Orders List */}
        <div className="space-y-4 lg:col-span-8">
          <h2 className="text-xl font-normal tracking-tight text-foreground">
            Order History ({orders.length})
          </h2>

          {orders.length === 0 ? (
            <div className="border border-border bg-white p-8 text-center">
              <p className="text-sm text-muted-foreground">
                You haven&apos;t placed an order yet with this mobile number.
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
                  <article
                    key={order.orderNumber}
                    className="border border-border bg-white p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                      <div>
                        <span className="text-sm font-bold text-foreground">
                          Order #{order.orderNumber}
                        </span>
                        <span className="ml-2 text-xs text-muted-foreground">{dateLabel}</span>
                      </div>
                      <span
                        className={`rounded-full px-3 py-1 text-[11px] font-semibold ${badge.style}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <ul className="mt-4 space-y-3">
                      {order.items.map((item, idx) => (
                        <li key={`${item.slug}-${idx}`} className="flex items-center gap-3">
                          <div className="relative h-14 w-14 shrink-0 overflow-hidden border border-border bg-blush-soft">
                            <Image
                              src={item.image || '/products/red-rose-bouquet.png'}
                              alt={item.name}
                              fill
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

                    {order.customer?.notes && (
                      <p className="mt-3 bg-blush-soft px-3 py-2 text-xs text-foreground/85">
                        <span className="font-semibold">Notes: </span>
                        {order.customer.notes}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
                      <div className="text-sm">
                        <span className="text-muted-foreground">Total: </span>
                        <span className="font-bold text-sale">
                          {formatPrice(order.subtotal)}
                        </span>
                        <span className="ml-2 text-xs text-muted-foreground">(Prepaid)</span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleReorder(order)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-foreground px-4 text-xs font-medium text-foreground transition-colors hover:bg-foreground hover:text-white"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Reorder
                        </button>
                        <a
                          href={whatsappLink(
                            `Hi Bloom Blossom! Checking status for Order #${order.orderNumber}.`,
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
          <h2 className="text-xl font-normal tracking-tight text-foreground">
            Saved Addresses
          </h2>
          {savedAddresses.length === 0 ? (
            <div className="border border-border bg-white p-5 text-xs text-muted-foreground">
              Your delivery address is saved automatically when you place your first order.
            </div>
          ) : (
            <div className="space-y-3">
              {savedAddresses.map((addr, idx) => (
                <div key={`${addr.pincode}-${idx}`} className="border border-border bg-white p-4">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
                    <div className="text-xs leading-relaxed text-foreground/85">
                      <p className="font-bold text-foreground">{addr.label || 'Delivery Address'}</p>
                      <p className="mt-1">{addr.address}</p>
                      <p>
                        {addr.city} — {addr.pincode}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border border-border bg-blush-soft p-4 text-xs leading-relaxed text-plum">
            <p className="font-bold text-foreground">Delivery Status Updates</p>
            <p className="mt-1 text-foreground/80">
              Our studio shares preparation photos and dispatch confirmations directly via WhatsApp
              for every local and pan-India order.
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
