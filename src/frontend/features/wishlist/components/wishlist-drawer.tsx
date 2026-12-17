'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Heart, ShoppingBag, Trash2 } from 'lucide-react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/frontend/components/ui/sheet'
import { useWishlist } from '../wishlist-context'
import { useCart } from '@/frontend/features/cart/cart-context'
import { formatPrice, getDiscountInfo, isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { apiFetch } from '@/frontend/lib/api-client'
import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { toast } from 'sonner'

export function WishlistDrawer() {
  const { items, count, isOpen, close, remove } = useWishlist()
  const { addItem } = useCart()
  const [stockMap, setStockMap] = useState<
    Record<string, { inStock: boolean; price: number; originalPrice?: number; image: string }>
  >({})

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    apiFetch('/api/store-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.catalogBySlug) {
          setStockMap(data.catalogBySlug)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [isOpen])

  return (
    <Sheet open={isOpen} onOpenChange={(o) => (o ? null : close())}>
      <SheetContent className="flex w-full flex-col gap-0 bg-white p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border px-5 py-4">
          <SheetTitle className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Heart className="h-4 w-4 fill-sale text-sale" strokeWidth={1.75} />
            My Wishlist {count > 0 && <span className="text-sm font-normal text-muted-foreground">({count})</span>}
          </SheetTitle>
        </SheetHeader>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-blush-soft">
              <Heart className="h-7 w-7 text-sale" strokeWidth={1.5} />
            </div>
            <div>
              <p className="text-lg font-semibold text-foreground">Your wishlist is empty</p>
              <p className="mt-1 text-sm text-muted-foreground text-pretty">
                Save the bouquets and hampers you love and revisit them anytime.
              </p>
            </div>
            <Link
              href="/shop"
              onClick={close}
              className="rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black/85"
            >
              Explore Store
            </Link>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-4">
            <ul className="divide-y divide-border">
              {items.map((item) => {
                const live = stockMap[item.slug]
                const livePrice = live?.price ?? item.price
                const liveOrig = live ? live.originalPrice : item.originalPrice
                const isSoldOut = live ? !live.inStock : false
                const { hasDiscount, percent } = getDiscountInfo(livePrice, liveOrig)
                return (
                  <li key={item.slug} className="flex gap-3 py-4 first:pt-0 last:pb-0">
                    <Link
                      href={`/product/${item.slug}`}
                      onClick={close}
                      className="relative h-20 w-20 shrink-0 overflow-hidden bg-blush-soft"
                    >
                      <Image
                        src={live?.image || item.image || DEFAULT_PRODUCT_IMAGE}
                        alt={item.name}
                        fill
                        unoptimized={isUnoptimizedImageSrc(live?.image || item.image)}
                        sizes="80px"
                        className="object-cover"
                      />
                    </Link>
                    <div className="flex flex-1 flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/product/${item.slug}`}
                          onClick={close}
                          className="line-clamp-2 text-sm font-bold leading-snug text-foreground hover:text-sale"
                        >
                          {item.name}
                        </Link>
                        <button
                          type="button"
                          onClick={() => remove(item.slug)}
                          aria-label={`Remove ${item.name} from wishlist`}
                          className="p-1 text-muted-foreground transition-colors hover:text-foreground"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="text-sm font-bold text-sale">
                            {formatPrice(livePrice)}
                          </span>
                          {hasDiscount && (
                            <>
                              <span className="text-xs text-muted-foreground line-through">
                                {formatPrice(liveOrig!)}
                              </span>
                              <span className="text-[11px] font-bold text-plum">
                                ({percent}% OFF)
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={isSoldOut}
                          onClick={() => {
                            if (isSoldOut) return
                            addItem({
                              slug: item.slug,
                              name: item.name,
                              price: livePrice,
                              originalPrice: liveOrig,
                              image: live?.image || item.image,
                            })
                            toast.success(`${item.name} moved to cart`)
                            close()
                          }}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-foreground px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-foreground hover:text-white disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" strokeWidth={1.5} />
                          {isSoldOut ? 'Sold out' : 'Add to cart'}
                        </button>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
