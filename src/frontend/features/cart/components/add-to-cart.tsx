'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Minus, Plus, Sparkles } from 'lucide-react'
import { useCart } from '../cart-context'
import { useWishlist } from '@/frontend/features/wishlist/wishlist-context'
import { formatPrice } from '@/frontend/lib/format'
import { cn } from '@/frontend/lib/utils'

type AddToCartProps = {
  slug: string
  name: string
  price: number
  originalPrice?: number
  image: string
  maxQty?: number
}

export function AddToCart({
  slug,
  name,
  price,
  originalPrice,
  image,
  maxQty = 50,
}: AddToCartProps) {
  const router = useRouter()
  const {
    addItem,
    close,
    isOpen: cartOpen,
    giftNote,
    setGiftNote,
    substitutionPreference,
    setSubstitutionPreference,
  } = useCart()
  const { isOpen: wishlistOpen } = useWishlist()
  const [qty, setQty] = useState(1)
  const [noteOpen, setNoteOpen] = useState(false)
  const [justAdded, setJustAdded] = useState(false)
  const [showStickyMobile, setShowStickyMobile] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const target = sentinelRef.current
    if (!target || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) => {
        const visible = !entry.isIntersecting && entry.boundingClientRect.top < 0
        setShowStickyMobile(visible)
        window.dispatchEvent(new CustomEvent('bb-sticky-atc', { detail: visible }))
      },
      { threshold: 0 },
    )
    observer.observe(target)
    return () => {
      observer.disconnect()
      window.dispatchEvent(new CustomEvent('bb-sticky-atc', { detail: false }))
    }
  }, [])

  function handleAdd() {
    addItem({ slug, name, price, originalPrice, image }, qty)
    setJustAdded(true)
    setTimeout(() => setJustAdded(false), 1200)
  }

  function handleBuyNow() {
    addItem({ slug, name, price, originalPrice, image }, qty)
    close()
    router.push('/checkout')
  }

  return (
    <div className="space-y-4">
      <div ref={sentinelRef}>
        <span className="mb-1.5 block text-xs font-medium text-muted-foreground">
          Quantity
        </span>
        <div className="inline-flex h-11 items-center border border-foreground/40 bg-white">
          <button
            type="button"
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            aria-label="Decrease quantity"
            className="flex h-full w-11 items-center justify-center text-foreground transition-colors hover:bg-blush-soft"
          >
            <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
          <span className="w-10 text-center text-sm font-medium tabular-nums">
            {qty}
          </span>
          <button
            type="button"
            disabled={qty >= maxQty}
            onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
            aria-label="Increase quantity"
            className="flex h-full w-11 items-center justify-center text-foreground transition-colors hover:bg-blush-soft disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div className="space-y-2.5">
        <button
          type="button"
          onClick={handleAdd}
          className={cn(
            'flex h-11 w-full items-center justify-center gap-2 rounded-full border px-6 text-sm font-medium transition-colors active:scale-[0.99]',
            justAdded
              ? 'border-foreground bg-foreground text-white'
              : 'border-foreground bg-white text-foreground hover:bg-foreground hover:text-white',
          )}
        >
          {justAdded ? (
            <>
              <Check className="h-4 w-4" /> Added to cart
            </>
          ) : (
            'Add to cart'
          )}
        </button>

        <button
          type="button"
          onClick={handleBuyNow}
          className="flex h-11 w-full items-center justify-center rounded-full bg-foreground px-6 text-sm font-medium text-white transition-colors hover:bg-black/85 active:scale-[0.99]"
        >
          Buy it now
        </button>

        <button
          type="button"
          onClick={() => setNoteOpen((v) => !v)}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-sale bg-white px-6 text-sm font-medium text-sale transition-colors hover:bg-blush-soft"
        >
          <Sparkles className="h-4 w-4" strokeWidth={1.6} />
          {giftNote ? 'Edit Personalised Gift Note' : 'Add a Personalised Note (Free)'}
        </button>

        {noteOpen && (
          <div className="space-y-3 border border-border bg-blush-soft p-3.5">
            <div>
              <label
                htmlFor="pdp-gift-note"
                className="mb-1.5 block text-xs font-semibold text-plum"
              >
                Message for your bouquet / hamper card (0–250 chars)
              </label>
              <textarea
                id="pdp-gift-note"
                rows={3}
                maxLength={250}
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                placeholder="Write your heartfelt message here — included with your gift."
                className="w-full border border-border bg-white px-3 py-2 text-sm text-foreground outline-none focus:border-foreground"
              />
              <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                <span>Carried automatically to checkout</span>
                <span>{giftNote.length}/250</span>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-plum">
                If a seasonal bloom shade varies:
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSubstitutionPreference('confirm-whatsapp')}
                  className={cn(
                    'border px-2.5 py-2 text-left text-[11px] leading-snug',
                    substitutionPreference === 'confirm-whatsapp'
                      ? 'border-foreground bg-white font-semibold text-foreground'
                      : 'border-border bg-white/60 text-muted-foreground',
                  )}
                >
                  Confirm on WhatsApp first
                </button>
                <button
                  type="button"
                  onClick={() => setSubstitutionPreference('artist-choice')}
                  className={cn(
                    'border px-2.5 py-2 text-left text-[11px] leading-snug',
                    substitutionPreference === 'artist-choice'
                      ? 'border-foreground bg-white font-semibold text-foreground'
                      : 'border-border bg-white/60 text-muted-foreground',
                  )}
                >
                  Artist&apos;s choice matching theme
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Sticky Add-to-Cart Bar */}
      {showStickyMobile && !cartOpen && !wishlistOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-border bg-white/95 px-3 py-2.5 shadow-soft-lg backdrop-blur-sm md:hidden">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-foreground">{name}</p>
            <p className="text-sm font-bold text-sale">{formatPrice(price * qty)}</p>
          </div>
          <button
            type="button"
            onClick={handleAdd}
            className="shrink-0 rounded-full bg-foreground px-5 py-2.5 text-xs font-medium text-white active:scale-95"
          >
            {justAdded ? 'Added ✓' : 'Add to cart'}
          </button>
        </div>
      )}
    </div>
  )
}
