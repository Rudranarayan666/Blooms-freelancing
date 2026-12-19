'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Check, ChevronLeft, ChevronRight, Gift, Heart, X } from 'lucide-react'
import type { Product } from '@/shared/types/catalog'
import { useCart } from '@/frontend/features/cart/cart-context'
import { useWishlist } from '@/frontend/features/wishlist/wishlist-context'
import { formatPrice, getDiscountInfo, isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { cn } from '@/frontend/lib/utils'

export function QuickViewModal({
  product,
  onClose,
}: {
  product: Product
  onClose: () => void
}) {
  const { addItem } = useCart()
  const { has, toggle } = useWishlist()
  const gallery = product.images.filter(Boolean)
  const [imgIdx, setImgIdx] = useState(0)
  const [added, setAdded] = useState(false)

  useEffect(() => {
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (gallery.length > 1 && e.key === 'ArrowLeft') {
        setImgIdx((i) => (i - 1 + gallery.length) % gallery.length)
      } else if (gallery.length > 1 && e.key === 'ArrowRight') {
        setImgIdx((i) => (i + 1) % gallery.length)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      prevFocus?.focus()
    }
  }, [onClose, gallery.length])

  const { hasDiscount, percent, savings } = getDiscountInfo(product.price, product.originalPrice)
  const isOutOfStock = product.inStock === false
  const isWishlisted = has(product.slug)

  function handleAdd() {
    if (isOutOfStock) return
    addItem({
      slug: product.slug,
      name: product.name,
      price: product.price,
      originalPrice: product.originalPrice,
      image: gallery[0] ?? '',
    })
    setAdded(true)
    setTimeout(() => {
      setAdded(false)
      onClose()
    }, 500)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Quick view ${product.name}`}
      onClick={onClose}
      className="fixed inset-0 z-[110] flex items-end justify-center bg-black/55 p-0 backdrop-blur-[1px] sm:items-center sm:p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative grid max-h-[90vh] w-full max-w-2xl overflow-y-auto bg-white shadow-soft-lg sm:grid-cols-12"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close quick view"
          className="absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-foreground shadow-sm hover:bg-blush-soft"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Image side */}
        <div className="relative aspect-[4/4] w-full bg-blush-soft sm:col-span-6 sm:aspect-[4/5]">
          {gallery[imgIdx] ? (
            <Image
              src={gallery[imgIdx]}
              alt={product.name}
              fill
              unoptimized={isUnoptimizedImageSrc(gallery[imgIdx])}
              sizes="(max-width: 639px) 100vw, 340px"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-plum/55">
              <Gift className="h-9 w-9" strokeWidth={1.3} />
              <span className="text-xs font-medium uppercase tracking-wider">Photo Coming Soon</span>
            </div>
          )}
          {gallery.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous image"
                onClick={() => setImgIdx((i) => (i - 1 + gallery.length) % gallery.length)}
                className="absolute left-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Next image"
                onClick={() => setImgIdx((i) => (i + 1) % gallery.length)}
                className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        {/* Details side */}
        <div className="flex flex-col p-5 sm:col-span-6 sm:p-6">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            BLOOM BLOSSOM · {product.availability === 'in-stock' ? 'READY TO CRAFT' : 'MADE TO ORDER'}
          </span>

          <h2 className="mt-1.5 text-xl font-bold leading-snug text-foreground">
            {product.name}
          </h2>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="text-lg font-bold text-sale">{formatPrice(product.price)}</span>
            {hasDiscount && (
              <span className="text-sm text-muted-foreground line-through">
                {formatPrice(product.originalPrice!)}
              </span>
            )}
            {isOutOfStock ? (
              <span className="rounded-full bg-[#484848] px-2.5 py-0.5 text-[11px] font-medium text-white">
                Sold out
              </span>
            ) : hasDiscount ? (
              <span className="rounded-full bg-sale px-2.5 py-0.5 text-[11px] font-bold text-white">
                {percent}% OFF
              </span>
            ) : null}
          </div>

          {hasDiscount && (
            <p className="mt-1 text-xs font-semibold text-plum">
              You save {formatPrice(savings)}
            </p>
          )}

          <p className="mt-3 line-clamp-4 text-sm leading-relaxed text-foreground/80">
            {product.description}
          </p>

          <p className="mt-3 bg-blush-soft px-3 py-2 text-xs text-plum">
            Handmade in Thane · Prepaid online via Razorpay (optional partial advance on eligible gifts).
          </p>

          <div className="mt-auto flex flex-col gap-2.5 pt-5">
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={handleAdd}
              className={cn(
                'flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-medium transition-colors',
                isOutOfStock
                  ? 'cursor-not-allowed border border-border bg-muted text-muted-foreground'
                  : 'bg-foreground text-white hover:bg-black/85',
              )}
            >
              {isOutOfStock ? (
                'Sold out'
              ) : added ? (
                <>
                  <Check className="h-4 w-4" /> Added to cart
                </>
              ) : (
                'Add to cart'
              )}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  toggle({
                    slug: product.slug,
                    name: product.name,
                    price: product.price,
                    originalPrice: product.originalPrice,
                    image: gallery[0] ?? '',
                  })
                }
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-border text-xs font-medium text-foreground transition-colors hover:border-foreground"
              >
                <Heart
                  className={cn('h-3.5 w-3.5', isWishlisted ? 'fill-sale text-sale' : 'text-sale')}
                />
                {isWishlisted ? 'Saved' : 'Save'}
              </button>

              <Link
                href={`/product/${product.slug}`}
                onClick={onClose}
                className="flex h-10 flex-1 items-center justify-center rounded-full border border-foreground text-xs font-medium text-foreground transition-colors hover:bg-blush-soft"
              >
                Full details →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
