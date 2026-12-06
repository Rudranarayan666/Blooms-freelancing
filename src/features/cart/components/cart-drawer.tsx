'use client'

import Image from 'next/image'
import Link from 'next/link'
import { Minus, Plus, Trash2, ShoppingBag, ShieldCheck, Truck } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from '@/components/ui/sheet'
import { useCart } from '../cart-context'
import { formatPrice } from '@/lib/format'
import { cn } from '@/lib/utils'

export function CartDrawer() {
  const {
    items,
    isOpen,
    close,
    setQty,
    removeItem,
    subtotal,
    totalSavings,
    giftNote,
    setGiftNote,
    substitutionPreference,
    setSubstitutionPreference,
  } = useCart()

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
                    Fresh bouquets deliver within Mumbai &amp; Thane; hampers ship across India.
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
                {items.map((item) => (
                  <li key={item.slug} className="flex gap-3.5">
                    <Link
                      href={`/product/${item.slug}`}
                      onClick={close}
                      className="relative h-20 w-20 shrink-0 overflow-hidden border border-border bg-blush-soft"
                    >
                      <Image
                        src={item.image || '/products/red-rose-bouquet.png'}
                        alt={item.name}
                        fill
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

                      <div className="mt-0.5 flex items-baseline gap-2">
                        <span className="text-xs font-semibold text-sale">
                          {formatPrice(item.price)}
                        </span>
                        {item.originalPrice && item.originalPrice > item.price && (
                          <span className="text-[11px] text-[#767676] line-through">
                            {formatPrice(item.originalPrice)}
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex items-center gap-3">
                        <div className="inline-flex h-8 items-center border border-foreground/35 bg-white">
                          <button
                            type="button"
                            onClick={() => setQty(item.slug, item.qty - 1)}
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
                            onClick={() => setQty(item.slug, item.qty + 1)}
                            aria-label="Increase quantity"
                            className="flex h-full w-8 items-center justify-center text-foreground hover:bg-blush-soft"
                          >
                            <Plus className="h-3 w-3" strokeWidth={1.8} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(item.slug)}
                          aria-label={`Remove ${item.name}`}
                          className="p-1 text-muted-foreground transition-colors hover:text-sale"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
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
                  <span>Product discounts saved</span>
                  <span>−{formatPrice(totalSavings)}</span>
                </div>
              )}
              <div className="flex w-full items-baseline justify-between">
                <span className="text-sm font-medium text-foreground">Items subtotal</span>
                <span className="text-base font-bold tabular-nums text-foreground">
                  {formatPrice(subtotal)}
                </span>
              </div>
              <p className="mb-3 w-full text-xs text-muted-foreground">
                Shipping &amp; prepaid payment details appear at checkout.
              </p>
              <Link
                href="/checkout"
                onClick={close}
                className="flex h-11 w-full items-center justify-center rounded-full bg-foreground px-6 text-sm font-medium text-white transition-colors hover:bg-black/85"
              >
                Proceed to Prepaid Checkout
              </Link>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
