'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Minus, Plus, Trash2, ShoppingBag, ShieldCheck, Truck } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from '@/frontend/components/ui/sheet'
import { getCartLineId, useCart } from '../cart-context'
import { computeShippingFee, formatPrice, isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { apiFetch } from '@/frontend/lib/api-client'
import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { cn } from '@/frontend/lib/utils'

type LiveCatalogItem = {
  name: string
  price: number
  originalPrice?: number
  inStock: boolean
  stockQuantity: number
  image: string
}

export function CartDrawer() {
  const {
    items,
    isOpen,
    close,
    setQty,
    removeItem,
    syncPrices,
    subtotal,
    totalSavings,
    giftNote,
    setGiftNote,
    substitutionPreference,
    setSubstitutionPreference,
  } = useCart()

  const [storeConfig, setStoreConfig] = useState<{
    deliveryFee: number
    freeDeliveryAbove: number
    catalogBySlug: Record<string, LiveCatalogItem>
  }>({
    deliveryFee: 0,
    freeDeliveryAbove: 999,
    catalogBySlug: {},
  })

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    apiFetch('/api/store-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return
        setStoreConfig({
          deliveryFee: Number(data.deliveryFee ?? 0),
          freeDeliveryAbove: Number(data.freeDeliveryAbove ?? 999),
          catalogBySlug: data.catalogBySlug ?? {},
        })
        if (data.catalogBySlug) {
          syncPrices(data.catalogBySlug)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [isOpen, syncPrices])

  const shippingCost = computeShippingFee(
    subtotal,
    storeConfig.deliveryFee,
    storeConfig.freeDeliveryAbove,
  )
  const amountToFreeDelivery =
    storeConfig.deliveryFee > 0 && storeConfig.freeDeliveryAbove > 0
      ? Math.max(0, storeConfig.freeDeliveryAbove - subtotal)
      : 0
  const hasStockIssue = items.some((it) => {
    const live = storeConfig.catalogBySlug[it.slug]
    if (live) {
      if (!live.inStock) return true
      if (live.stockQuantity > 0 && it.qty > live.stockQuantity) return true
    }
    if (it.itemType === 'custom-hamper' && it.addonSlugs?.length) {
      return it.addonSlugs.some((addon) => {
        const liveAddon = storeConfig.catalogBySlug[addon.slug]
        if (!liveAddon) return false
        if (!liveAddon.inStock) return true
        return liveAddon.stockQuantity > 0 && addon.qty * it.qty > liveAddon.stockQuantity
      })
    }
    return false
  })

  return (
    <Sheet open={isOpen} onOpenChange={(o) => (o ? null : close())}>
      <SheetContent className="flex w-full flex-col gap-0 bg-white p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border px-5 py-4">
          <SheetTitle className="text-xl font-normal tracking-tight text-foreground">
            Your cart
          </SheetTitle>
        </SheetHeader>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-blush-soft">
              <ShoppingBag className="h-7 w-7 text-plum" strokeWidth={1.5} />
            </div>
            <p className="text-base leading-relaxed text-muted-foreground text-pretty">
              Your cart is empty. Explore our bouquets or use Gift Finder to pick a gift.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link
                href="/shop"
                onClick={close}
                className="rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black/85"
              >
                Browse gifts
              </Link>
              <Link
                href="/gift-finder"
                onClick={close}
                className="rounded-full border border-foreground px-6 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-blush-soft"
              >
                Gift Finder
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mx-4 mt-4 rounded-lg border border-border bg-blush-soft px-4 py-3 text-xs leading-relaxed text-plum">
              <div className="flex items-start gap-2">
                <Truck className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.6} />
                <div>
                  <p className="font-bold text-foreground">
                    Handcrafted in Thane · Prepaid Only
                  </p>
                  <p className="mt-0.5 text-foreground/80">
                    {storeConfig.deliveryFee > 0 ? (
                      amountToFreeDelivery > 0 ? (
                        <>
                          Add <strong>{formatPrice(amountToFreeDelivery)}</strong> more to unlock{' '}
                          <strong>FREE delivery</strong> (Orders above{' '}
                          {formatPrice(storeConfig.freeDeliveryAbove)}).
                        </>
                      ) : (
                        <>
                          <strong>Free delivery unlocked!</strong> Fresh bouquets deliver across
                          Mumbai &amp; Thane; hampers ship pan-India.
                        </>
                      )
                    ) : (
                      'Fresh bouquets deliver across Mumbai & Thane; delivery confirmed via WhatsApp by pincode.'
                    )}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between border-b border-border px-5 pb-2 text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
              <span>Product</span>
              <span>Total</span>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              <ul className="space-y-5">
                {items.map((item) => {
                  const lineId = getCartLineId(item)
                  const live = storeConfig.catalogBySlug[item.slug]
                  const addonStockIssue =
                    item.itemType === 'custom-hamper' &&
                    Boolean(
                      item.addonSlugs?.some((addon) => {
                        const liveAddon = storeConfig.catalogBySlug[addon.slug]
                        if (!liveAddon) return false
                        return (
                          !liveAddon.inStock ||
                          (liveAddon.stockQuantity > 0 && addon.qty * item.qty > liveAddon.stockQuantity)
                        )
                      }),
                    )
                  const isSoldOut = live ? !live.inStock : false
                  const maxStock =
                    live && live.stockQuantity > 0 ? live.stockQuantity : 50
                  const exceedsStock =
                    addonStockIssue || (live && live.stockQuantity > 0 ? item.qty > live.stockQuantity : false)

                  return (
                  <li key={lineId} className="flex gap-3.5">
                    <Link
                      href={`/product/${item.slug}`}
                      onClick={close}
                      className="relative h-20 w-20 shrink-0 overflow-hidden border border-border bg-blush-soft"
                    >
                      <Image
                        src={item.image || DEFAULT_PRODUCT_IMAGE}
                        alt={item.name}
                        fill
                        unoptimized={isUnoptimizedImageSrc(item.image)}
                        sizes="80px"
                        className="object-cover"
                      />
                    </Link>

                    <div className="flex flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/product/${item.slug}`}
                          onClick={close}
                          className="line-clamp-2 text-sm font-medium leading-snug text-foreground hover:underline"
                        >
                          {item.name}
                        </Link>
                        <span className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                          {formatPrice(item.price * item.qty)}
                        </span>
                      </div>

                      {item.itemType === 'custom-hamper' && item.addonSlugs && item.addonSlugs.length > 0 && (
                        <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                          Add-ons:{' '}
                          {item.addonSlugs.map((a) => `${a.qty}× ${a.name ?? a.slug}`).join(', ')}
                        </p>
                      )}

                      <div className="mt-0.5 flex items-baseline gap-2">
                        <span className="text-xs font-semibold text-sale">
                          {formatPrice(item.price)}
                        </span>
                        {item.originalPrice && item.originalPrice > item.price && (
                          <span className="text-[11px] text-muted-foreground line-through">
                            {formatPrice(item.originalPrice)}
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex items-center gap-3">
                        <div className="inline-flex h-8 items-center border border-foreground/35 bg-white">
                          <button
                            type="button"
                            onClick={() => setQty(lineId, item.qty - 1)}
                            aria-label="Decrease quantity"
                            className="flex h-full w-8 items-center justify-center text-foreground hover:bg-blush-soft"
                          >
                            <Minus className="h-3 w-3" strokeWidth={1.8} />
                          </button>
                          <span className="w-7 text-center text-xs font-medium tabular-nums">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            disabled={isSoldOut || item.qty >= maxStock}
                            onClick={() => setQty(lineId, Math.min(maxStock, item.qty + 1))}
                            aria-label="Increase quantity"
                            className="flex h-full w-8 items-center justify-center text-foreground hover:bg-blush-soft disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" strokeWidth={1.8} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(lineId)}
                          aria-label={`Remove ${item.name}`}
                          className="p-1 text-muted-foreground transition-colors hover:text-sale"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                      {(isSoldOut || exceedsStock) && (
                        <p className="mt-1.5 text-[11px] font-semibold text-sale">
                          {isSoldOut
                            ? 'Currently sold out — remove to continue.'
                            : addonStockIssue
                              ? 'An add-on in this hamper is unavailable or low in stock.'
                              : `Only ${maxStock} left in stock — reduce quantity.`}
                        </p>
                      )}
                    </div>
                  </li>
                  )
                })}
              </ul>

              <div className="mt-5 space-y-3 border-t border-border pt-4">
                <div>
                  <label
                    htmlFor="cart-gift-note"
                    className="mb-1.5 block text-xs font-medium text-muted-foreground"
                  >
                    Gift / Message Card Note (Optional)
                  </label>
                  <textarea
                    id="cart-gift-note"
                    rows={2}
                    maxLength={250}
                    value={giftNote}
                    onChange={(e) => setGiftNote(e.target.value)}
                    placeholder="Add a personal note for the recipient..."
                    className="w-full border border-border bg-white px-3 py-2 text-xs text-foreground outline-none focus:border-foreground"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-plum" />
                    <span>If a seasonal bloom shade varies:</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSubstitutionPreference('confirm-whatsapp')}
                      className={cn(
                        'border px-2.5 py-1.5 text-left text-[11px] leading-tight transition-colors',
                        substitutionPreference === 'confirm-whatsapp'
                          ? 'border-foreground bg-blush-soft font-semibold text-foreground'
                          : 'border-border bg-white text-muted-foreground',
                      )}
                    >
                      Ask me on WhatsApp first
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubstitutionPreference('artist-choice')}
                      className={cn(
                        'border px-2.5 py-1.5 text-left text-[11px] leading-tight transition-colors',
                        substitutionPreference === 'artist-choice'
                          ? 'border-foreground bg-blush-soft font-semibold text-foreground'
                          : 'border-border bg-white text-muted-foreground',
                      )}
                    >
                      Artist&apos;s choice matching look
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <SheetFooter className="border-t border-border bg-white px-5 py-4">
              {totalSavings > 0 && (
                <div className="mb-1 flex w-full items-center justify-between text-xs font-semibold text-plum">
                  <span>You save</span>
                  <span>−{formatPrice(totalSavings)}</span>
                </div>
              )}
              <div className="flex w-full items-baseline justify-between">
                <span className="text-sm font-medium text-foreground">Items subtotal</span>
                <span className="text-base font-bold tabular-nums text-foreground">
                  {formatPrice(subtotal)}
                </span>
              </div>
              {storeConfig.deliveryFee > 0 && (
                <div className="mt-1 flex w-full items-baseline justify-between text-xs text-muted-foreground">
                  <span>Estimated delivery</span>
                  <span className="font-medium text-foreground">
                    {shippingCost === 0 ? 'Free' : formatPrice(shippingCost)}
                  </span>
                </div>
              )}
              <p className="mb-3 mt-1 w-full text-xs text-muted-foreground">
                {storeConfig.deliveryFee > 0
                  ? 'Prepaid checkout (UPI / Cards / WhatsApp).'
                  : 'Delivery charge confirmed via WhatsApp by pincode.'}
              </p>
              {hasStockIssue ? (
                <button
                  type="button"
                  disabled
                  className="flex h-11 w-full cursor-not-allowed items-center justify-center rounded-full border border-border bg-muted px-6 text-xs font-medium text-muted-foreground"
                >
                  Update sold-out / low-stock items above
                </button>
              ) : (
                <Link
                  href="/checkout"
                  onClick={close}
                  className="flex h-11 w-full items-center justify-center rounded-full bg-foreground px-6 text-sm font-medium text-white transition-colors hover:bg-black/85"
                >
                  Proceed to Prepaid Checkout
                </Link>
              )}
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
