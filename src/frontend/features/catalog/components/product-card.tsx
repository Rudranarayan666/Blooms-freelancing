'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Check, Eye, Flame, Gift, Heart } from 'lucide-react'
import { toast } from 'sonner'
import { useCart } from '@/frontend/features/cart/cart-context'
import { useWishlist } from '@/frontend/features/wishlist/wishlist-context'
import { isProductTrending } from '@/frontend/features/catalog/discovery-config'
import type { Product } from '@/shared/types/catalog'
import { formatPrice, getDiscountInfo, isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { cn } from '@/frontend/lib/utils'
import { QuickViewModal } from './quick-view-modal'

export function ProductCard({
  product,
  hideAction = false,
}: {
  product: Product
  index?: number
  hideAction?: boolean
}) {
  const { addItem } = useCart()
  const { has, toggle } = useWishlist()
  const [quickViewOpen, setQuickViewOpen] = useState(false)
  const [justAdded, setJustAdded] = useState(false)

  const primaryImage = product.images[0] || ''
  const secondaryImage = product.images[1]
  const { hasDiscount, percent, savings } = getDiscountInfo(product.price, product.originalPrice)
  const isOutOfStock = product.inStock === false
  const isTrending = !isOutOfStock && isProductTrending(product)
  const isWishlisted = has(product.slug)
  const lowStock =
    !isOutOfStock &&
    typeof product.stockQuantity === 'number' &&
    product.stockQuantity > 0 &&
    product.stockQuantity <= 5

  function handleQuickAdd() {
    if (isOutOfStock) return
    addItem({
      slug: product.slug,
      name: product.name,
      price: product.price,
      originalPrice: product.originalPrice,
      image: primaryImage || DEFAULT_PRODUCT_IMAGE,
    })
    setJustAdded(true)
    setTimeout(() => setJustAdded(false), 1200)
  }

  return (
    <>
      <article className="group flex h-full flex-col border border-[#efe5ea] bg-white transition-shadow duration-200 hover:shadow-soft">
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-blush-soft">
          <Link href={`/product/${product.slug}`} className="block h-full w-full">
            {primaryImage ? (
              <Image
                src={primaryImage}
                alt={product.name}
                fill
                loading="lazy"
                unoptimized={isUnoptimizedImageSrc(primaryImage)}
                sizes="(max-width: 639px) 48vw, (max-width: 1023px) 32vw, 24vw"
                className={cn(
                  'object-cover transition-all duration-300 ease-out group-hover:scale-[1.03]',
                  secondaryImage && 'group-hover:opacity-0',
                )}
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-plum/55">
                <Gift className="h-8 w-8" strokeWidth={1.3} />
                <span className="text-[11px] font-medium uppercase tracking-wider">
                  Photo Coming Soon
                </span>
              </div>
            )}
            {secondaryImage && (
              <Image
                src={secondaryImage}
                alt={`${product.name} alternate view`}
                fill
                loading="lazy"
                unoptimized={isUnoptimizedImageSrc(secondaryImage)}
                sizes="(max-width: 639px) 48vw, (max-width: 1023px) 32vw, 24vw"
                className="object-cover opacity-0 transition-all duration-300 ease-out group-hover:scale-[1.03] group-hover:opacity-100"
              />
            )}
          </Link>

          {/* Upper-left Trending pill when selling fast, or standard Wishlist button */}
          {isTrending ? (
            <span className="pointer-events-none absolute left-2.5 top-2.5 z-10 inline-flex items-center gap-1 rounded-full bg-sale px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white shadow-sm">
              <Flame className="h-3 w-3 fill-current" aria-hidden="true" />
              Trending
            </span>
          ) : null}

          <div
            className={cn(
              'z-10 flex',
              isTrending
                ? 'absolute right-2.5 top-2.5 flex-col gap-1.5'
                : 'contents',
            )}
          >
            {/* Wishlist toggle */}
            <button
              type="button"
              onClick={() => {
                const wasSaved = isWishlisted
                toggle({
                  slug: product.slug,
                  name: product.name,
                  price: product.price,
                  originalPrice: product.originalPrice,
                  image: primaryImage || DEFAULT_PRODUCT_IMAGE,
                })
                toast.success(
                  wasSaved
                    ? `Removed ${product.name} from wishlist`
                    : `Saved ${product.name} to wishlist`,
                )
              }}
              aria-label={
                isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`
              }
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full bg-white/95 shadow-sm transition-transform duration-150 hover:scale-105 active:scale-90',
                !isTrending && 'absolute left-2.5 top-2.5 z-10',
              )}
            >
              <Heart
                className={cn(
                  'h-4 w-4 transition-colors duration-150',
                  isWishlisted ? 'fill-sale text-sale' : 'text-sale',
                )}
                strokeWidth={1.75}
              />
            </button>

            {/* Quick View button */}
            <button
              type="button"
              onClick={() => setQuickViewOpen(true)}
              aria-label={`Quick view ${product.name}`}
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-foreground shadow-sm transition-all duration-150 hover:scale-105 active:scale-90 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100',
                !isTrending && 'absolute right-2.5 top-2.5 z-10',
              )}
            >
              <Eye className="h-4 w-4" strokeWidth={1.6} />
            </button>
          </div>

          {/* Bottom-right status pill — exact discount % shown clearly */}
          {isOutOfStock ? (
            <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-full bg-[#484848] px-2.5 py-0.5 text-[11px] font-medium text-white">
              Sold out
            </span>
          ) : hasDiscount ? (
            <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-full bg-sale px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white">
              {percent}% OFF
            </span>
          ) : product.bestSeller ? (
            <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-medium text-white">
              Popular
            </span>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col px-3 pb-3.5 pt-3 sm:px-3.5">
          <Link href={`/product/${product.slug}`} className="block">
            <h3 className="line-clamp-2 min-h-[2.35rem] text-[14px] font-bold leading-snug text-foreground transition-colors group-hover:text-sale sm:text-[15px]">
              {product.name}
            </h3>
          </Link>

          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="text-[14px] font-bold tracking-wide text-sale sm:text-[15px]">
              {formatPrice(product.price)}
            </span>
            {hasDiscount && (
              <span className="text-xs text-muted-foreground line-through sm:text-sm">
                {formatPrice(product.originalPrice!)}
              </span>
            )}
          </div>

          <div className="mt-1 min-h-[1.05rem]">
            {hasDiscount ? (
              <p className="text-[11px] font-semibold text-plum">
                Save {formatPrice(savings)} ({percent}% off)
              </p>
            ) : lowStock ? (
              <p className="text-[11px] font-semibold text-plum">
                Only {product.stockQuantity} left
              </p>
            ) : null}
          </div>

          {!hideAction && (
            <div className="mt-auto flex justify-center pt-3">
              <button
                type="button"
                disabled={isOutOfStock}
                onClick={handleQuickAdd}
                className={cn(
                  'inline-flex min-h-[34px] w-full max-w-[170px] items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium tracking-wide transition-colors duration-150 active:scale-[0.98]',
                  isOutOfStock
                    ? 'cursor-not-allowed border-border bg-white text-muted-foreground opacity-65'
                    : justAdded
                      ? 'border-foreground bg-foreground text-white'
                      : 'border-foreground bg-white text-foreground hover:bg-foreground hover:text-white',
                )}
              >
                {isOutOfStock ? (
                  'Sold out'
                ) : justAdded ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Added
                  </>
                ) : (
                  'Add to cart'
                )}
              </button>
            </div>
          )}
        </div>
      </article>

      {quickViewOpen && (
        <QuickViewModal product={product} onClose={() => setQuickViewOpen(false)} />
      )}
    </>
  )
}
