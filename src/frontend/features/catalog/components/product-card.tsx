'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Check, Eye, Heart } from 'lucide-react'
import { useCart } from '@/frontend/features/cart/cart-context'
import { useWishlist } from '@/frontend/features/wishlist/wishlist-context'
import type { Product } from '@/shared/types/catalog'
import { formatPrice } from '@/frontend/lib/format'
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

  const primaryImage = product.images[0] || '/products/red-rose-bouquet.png'
  const secondaryImage = product.images[1]
  const hasDiscount = Boolean(product.originalPrice && product.originalPrice > product.price)
  const isOutOfStock = product.inStock === false
  const isWishlisted = has(product.slug)

  function handleQuickAdd() {
    if (isOutOfStock) return
    addItem({
      slug: product.slug,
      name: product.name,
      price: product.price,
      image: primaryImage,
    })
    setJustAdded(true)
    setTimeout(() => setJustAdded(false), 1200)
  }

  return (
    <>
      <article className="group flex h-full flex-col border border-[#efe5ea] bg-white transition-shadow duration-200 hover:shadow-soft">
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-blush-soft">
          <Link href={`/product/${product.slug}`} className="block h-full w-full">
            <Image
              src={primaryImage}
              alt={product.name}
              fill
              loading="lazy"
              sizes="(max-width: 639px) 48vw, (max-width: 1023px) 32vw, 24vw"
              className={cn(
                'object-cover transition-all duration-300 ease-out group-hover:scale-[1.03]',
                secondaryImage && 'group-hover:opacity-0',
              )}
            />
            {secondaryImage && (
              <Image
                src={secondaryImage}
                alt={`${product.name} alternate view`}
                fill
                loading="lazy"
                sizes="(max-width: 639px) 48vw, (max-width: 1023px) 32vw, 24vw"
                className="object-cover opacity-0 transition-all duration-300 ease-out group-hover:scale-[1.03] group-hover:opacity-100"
              />
            )}
          </Link>

          {/* Top-left circular wishlist toggle */}
          <button
            type="button"
            onClick={() =>
              toggle({
                slug: product.slug,
                name: product.name,
                price: product.price,
                originalPrice: product.originalPrice,
                image: primaryImage,
              })
            }
            aria-label={
              isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`
            }
            className="absolute left-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 shadow-sm transition-transform duration-150 hover:scale-105 active:scale-90"
          >
            <Heart
              className={cn(
                'h-4 w-4 transition-colors duration-150',
                isWishlisted ? 'fill-sale text-sale' : 'text-sale',
              )}
              strokeWidth={1.75}
            />
          </button>

          {/* Top-right Quick View button */}
          <button
            type="button"
            onClick={() => setQuickViewOpen(true)}
            aria-label={`Quick view ${product.name}`}
            className="absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-foreground shadow-sm transition-all duration-150 hover:scale-105 active:scale-90 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
          >
            <Eye className="h-4 w-4" strokeWidth={1.6} />
          </button>

          {/* Bottom-right status pill */}
          {isOutOfStock ? (
            <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-full bg-[#484848] px-2.5 py-0.5 text-[11px] font-medium text-white">
              Sold out
            </span>
          ) : hasDiscount ? (
            <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-full bg-foreground px-2.5 py-0.5 text-[11px] font-medium text-white">
              Sale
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

          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            {hasDiscount && (
              <span className="text-xs text-[#767676] line-through sm:text-sm">
                {formatPrice(product.originalPrice!)}
              </span>
            )}
            <span className="text-[14px] font-bold tracking-wide text-sale sm:text-[15px]">
              {formatPrice(product.price)}
            </span>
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
