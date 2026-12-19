'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { ProductGallery } from '@/frontend/features/catalog/components/product-gallery'
import { ProductGrid } from '@/frontend/features/catalog/components/product-grid'
import { ShareProductButton } from '@/frontend/features/catalog/components/share-product-button'
import { ProductReviews } from '@/frontend/features/catalog/components/product-reviews'
import {
  RecentlyViewedSection,
  RecordRecentlyViewed,
} from '@/frontend/features/catalog/components/recently-viewed'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { AddToCart } from '@/frontend/features/cart/components/add-to-cart'
import { ProductWishlistButton } from '@/frontend/features/wishlist/components/product-wishlist-button'
import { apiFetch } from '@/frontend/lib/api-client'
import { fetchLiveCatalogSnapshot } from '@/frontend/lib/live-catalog-client'
import { formatPrice, getDiscountInfo } from '@/frontend/lib/format'
import { DEFAULT_PRODUCT_IMAGE, productInquiryMessage, whatsappLink } from '@/shared/config/site'
import type { Category, Product } from '@/shared/types/catalog'
import type { ReviewRecord } from '@/shared/types/commerce'
import type { PublicStaticSettings } from '@/frontend/lib/static-catalog'

const SLUG_RE = /^[a-z0-9-]{1,120}$/

export function LiveProductDetail({
  initialSlug,
  initialProduct,
  initialRelated = [],
  initialCategories = [],
  initialSettings,
  contactPhone,
}: {
  initialSlug: string
  initialProduct: Product | null
  initialRelated?: Product[]
  initialCategories?: Category[]
  initialSettings: PublicStaticSettings
  contactPhone: string
}) {
  const [product, setProduct] = useState<Product | null>(initialProduct)
  const [related, setRelated] = useState<Product[]>(initialRelated)
  const [categories, setCategories] = useState<Category[]>(initialCategories)
  const [reviews, setReviews] = useState<ReviewRecord[]>([])
  const [settings, setSettings] = useState<PublicStaticSettings>(initialSettings)
  const [phone, setPhone] = useState<string>(contactPhone)
  const [loading, setLoading] = useState<boolean>(!initialProduct)
  const [notFound, setNotFound] = useState<boolean>(false)

  useEffect(() => {
    let active = true

    const pathMatch = window.location.pathname.match(/^\/product\/([^/?#]+)/)
    const runtimeSlug = pathMatch ? decodeURIComponent(pathMatch[1]) : initialSlug
    if (!runtimeSlug || runtimeSlug === 'catalog-sync' || !SLUG_RE.test(runtimeSlug)) {
      if (!initialProduct) {
        queueMicrotask(() => {
          if (!active) return
          setLoading(false)
          setNotFound(true)
        })
      }
      return () => {
        active = false
      }
    }

    Promise.all([
      apiFetch(`/api/catalog/${encodeURIComponent(runtimeSlug)}`).then(async (res) => {
        if (res.status === 404) return { missing: true as const, data: null }
        if (!res.ok) return { missing: false as const, data: null }
        const data = (await res.json()) as {
          product?: Product
          related?: Product[]
          reviews?: ReviewRecord[]
        }
        return { missing: false as const, data }
      }),
      fetchLiveCatalogSnapshot(),
    ])
      .then(([productRes, snapshot]) => {
        if (!active) return
        if (snapshot) {
          if (snapshot.categories.length > 0) setCategories(snapshot.categories)
          if (snapshot.settings) setSettings(snapshot.settings)
          if (snapshot.siteContent?.contactPhone) setPhone(snapshot.siteContent.contactPhone)
        }
        if (productRes.data?.product) {
          setProduct(productRes.data.product)
          setRelated(Array.isArray(productRes.data.related) ? productRes.data.related : [])
          setReviews(Array.isArray(productRes.data.reviews) ? productRes.data.reviews : [])
          document.title =
            productRes.data.product.seoTitle ||
            `${productRes.data.product.name} — Bloom Blossom`
          setNotFound(false)
          return
        }
        if (initialProduct) return
        // Fallback: try finding the product in the live export snapshot if single-slug fetch errored transiently.
        const fromSnapshot = snapshot?.products.find((p) => p.slug === runtimeSlug) ?? null
        if (fromSnapshot) {
          setProduct(fromSnapshot)
          setRelated(
            (snapshot?.products ?? [])
              .filter((p) => p.slug !== fromSnapshot.slug)
              .slice(0, 4),
          )
          document.title = fromSnapshot.seoTitle || `${fromSnapshot.name} — Bloom Blossom`
          setNotFound(false)
        } else {
          setNotFound(true)
        }
      })
      .catch(() => {
        if (active && !initialProduct) setNotFound(true)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [initialProduct, initialSlug])

  if (loading && !product) {
    return (
      <div
        className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10"
        aria-busy="true"
        aria-label="Loading product details"
      >
        <div className="mb-6 h-4 w-52 animate-pulse rounded bg-blush-soft" />
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="aspect-[4/5] w-full animate-pulse border border-border bg-blush-soft lg:col-span-7" />
          <div className="space-y-4 lg:col-span-5">
            <div className="h-3 w-28 animate-pulse rounded bg-blush-soft" />
            <div className="h-8 w-3/4 animate-pulse rounded bg-blush-soft" />
            <div className="h-7 w-36 animate-pulse rounded bg-blush-soft" />
            <div className="h-12 w-full animate-pulse rounded-full bg-blush-soft" />
            <div className="h-12 w-full animate-pulse rounded-full bg-blush-soft" />
            <div className="h-28 w-full animate-pulse rounded bg-blush-soft" />
          </div>
        </div>
      </div>
    )
  }

  if (notFound || !product) {
    return (
      <div className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
        <span className="text-xs font-bold uppercase tracking-[0.14em] text-plum">
          404 · Product not found
        </span>
        <h1 className="mt-3 text-3xl font-normal tracking-tight text-foreground sm:text-4xl">
          We couldn&apos;t find that gift
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
          This bouquet or hamper may have moved or sold out. Explore our live collections or let
          our Gift Finder match something special.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link
            href="/shop"
            className="inline-flex h-11 items-center justify-center rounded-full bg-foreground px-7 text-sm font-medium text-white transition-colors hover:bg-black/85"
          >
            Browse All Products
          </Link>
          <Link
            href="/gift-finder"
            className="inline-flex h-11 items-center justify-center rounded-full border border-foreground bg-white px-7 text-sm font-medium text-foreground transition-colors hover:bg-blush-soft"
          >
            Try Gift Finder
          </Link>
        </div>
      </div>
    )
  }

  const categoryMap = new Map(categories.map((c) => [c.slug, c]))
  const availabilityLabel =
    product.availability === 'in-stock' ? 'In Stock' : 'Made to Order'
  const { hasDiscount, percent, savings } = getDiscountInfo(product.price, product.originalPrice)
  const isOutOfStock = product.inStock === false
  const lowStock =
    !isOutOfStock &&
    typeof product.stockQuantity === 'number' &&
    product.stockQuantity > 0 &&
    product.stockQuantity <= 5
  const primaryImage = product.images[0] || DEFAULT_PRODUCT_IMAGE
  const isFreshFlower =
    product.shippingType === 'local-fresh' ||
    (product.shippingType !== 'pan-india' && product.categories.includes('real'))

  return (
    <>
      <RecordRecentlyViewed product={product} />
      <div className="mx-auto max-w-[1280px] px-3 py-6 sm:px-6 md:py-10 lg:px-10">
        {/* Clean breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground sm:text-sm"
        >
          <Link href="/" className="hover:text-foreground">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.6} />
          <Link href="/shop" className="hover:text-foreground">
            All Products
          </Link>
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.6} />
          <span className="text-foreground">{product.name}</span>
        </nav>

        {/* 2-col PDP */}
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-7">
            <ProductGallery images={product.images} name={product.name} />
          </div>

          <div className="flex flex-col lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                BLOOM BLOSSOM
              </span>
              <ShareProductButton title={product.name} />
            </div>

            <h1 className="mt-1.5 text-2xl font-normal leading-tight tracking-tight text-foreground sm:text-3xl">
              {product.name}
            </h1>

            {/* Price + Explicit % OFF + Savings */}
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <span className="text-xl font-bold tracking-wide text-sale sm:text-2xl">
                {formatPrice(product.price)}
              </span>
              {hasDiscount && (
                <span className="text-base text-muted-foreground line-through sm:text-lg">
                  {formatPrice(product.originalPrice!)}
                </span>
              )}
              {isOutOfStock ? (
                <span className="rounded-full bg-[#484848] px-3 py-0.5 text-xs font-medium text-white">
                  Sold out
                </span>
              ) : hasDiscount ? (
                <span className="rounded-full bg-sale px-3 py-0.5 text-xs font-bold text-white">
                  {percent}% OFF
                </span>
              ) : null}
            </div>

            {hasDiscount && (
              <p className="mt-1 text-xs font-semibold text-plum">
                You save {formatPrice(savings)} on this gift
              </p>
            )}

            {lowStock && (
              <p className="mt-1 text-xs font-semibold text-sale">
                Only {product.stockQuantity} left in studio stock
              </p>
            )}

            <p className="mt-1.5 text-xs text-muted-foreground">
              Handcrafted to order ({availabilityLabel}) ·{' '}
              {isFreshFlower
                ? 'Fresh flower delivery across Mumbai & Thane (24–48 hrs)'
                : 'Pan-India hamper & keepsake delivery (3–7 working days)'}
            </p>

            {/* Collection links */}
            {product.categories.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {product.categories.map((c) => {
                  const cat = categoryMap.get(c)
                  if (!cat) return null
                  return (
                    <Link
                      key={c}
                      href={`/shop/${cat.slug}`}
                      className="rounded-full border border-border bg-blush-soft px-3 py-1 text-xs font-medium text-plum transition-colors hover:border-foreground"
                    >
                      {cat.name}
                    </Link>
                  )
                })}
              </div>
            )}

            {/* Actions */}
            <div className="mt-6 space-y-2.5">
              {isOutOfStock ? (
                <button
                  type="button"
                  disabled
                  className="flex h-11 w-full cursor-not-allowed items-center justify-center rounded-full border border-border bg-muted text-sm font-medium text-muted-foreground"
                >
                  Sold out
                </button>
              ) : (
                <AddToCart
                  slug={product.slug}
                  name={product.name}
                  price={product.price}
                  originalPrice={product.originalPrice}
                  image={primaryImage}
                  maxQty={
                    typeof product.stockQuantity === 'number' && product.stockQuantity > 0
                      ? product.stockQuantity
                      : 50
                  }
                />
              )}

              <ProductWishlistButton
                slug={product.slug}
                name={product.name}
                price={product.price}
                originalPrice={product.originalPrice}
                image={primaryImage}
              />

              <a
                href={whatsappLink(productInquiryMessage(product.name), phone)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border bg-white text-sm font-medium text-foreground transition-colors hover:border-foreground"
              >
                <WhatsAppIcon className="h-4 w-4 text-whatsapp" />
                Customise on WhatsApp
              </a>
            </div>

            {/* Description & Details */}
            <div className="mt-7 space-y-4 border-t border-border pt-6">
              <p className="text-sm leading-relaxed text-foreground/85 sm:text-[15px]">
                {product.description}
              </p>

              {product.productDetails && product.productDetails.length > 0 && (
                <div className="border-t border-border pt-4">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-foreground">
                    What&apos;s Included
                  </h2>
                  <ul className="mt-2.5 list-inside list-disc space-y-1.5 text-sm text-foreground/80">
                    {product.productDetails.map((detail, idx) => (
                      <li key={idx}>{detail}</li>
                    ))}
                  </ul>
                </div>
              )}

              {product.pleaseNote && (
                <div className="bg-blush-soft p-3.5 text-xs leading-relaxed text-plum">
                  <span className="font-bold">Please note: </span>
                  {product.pleaseNote}
                </div>
              )}

              <div className="divide-y divide-border border-y border-border">
                <details className="group py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-foreground">
                    <span>Delivery &amp; Prepaid Confirmation</span>
                    <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Orders are handcrafted prepaid only (no Cash on Delivery). Fresh bouquets
                    deliver within Mumbai &amp; Thane in 24–48 hours; hampers and keepsakes ship
                    across India in 3–7 working days.
                    {settings.localShippingFee > 0 && settings.freeShippingThresholdLocal > 0
                      ? ` Mumbai & Thane delivery is ${formatPrice(settings.localShippingFee)} (free on orders of ${formatPrice(settings.freeShippingThresholdLocal)} or more).`
                      : settings.localShippingFee > 0
                        ? ` Mumbai & Thane delivery is ${formatPrice(settings.localShippingFee)}.`
                        : ' Mumbai & Thane delivery is free.'}
                  </p>
                </details>

                <details className="group py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-foreground">
                    <span>Handmade Substitution Assurance</span>
                    <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Because natural stems and artisan wrapping materials vary subtly, minor
                    flower or ribbon substitutions of equal or higher value may occur. Choose your
                    approval preference inside the gift note section or cart drawer.
                  </p>
                </details>

                <details className="group py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-foreground">
                    <span>Care Instructions</span>
                    <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {isFreshFlower
                      ? 'Keep fresh flowers in a cool room away from direct afternoon sunlight and trim stem tips lightly if placing in a vase.'
                      : 'Store hampers, chocolate arrangements, and crochet keepsakes in a cool, dry place away from direct heat or moisture.'}
                  </p>
                </details>
              </div>
            </div>
          </div>
        </div>

        <ProductReviews
          productSlug={product.slug}
          productName={product.name}
          initialReviews={reviews}
        />

        {related.length > 0 && (
          <section className="mt-14 border-t border-border pt-10 md:mt-20">
            <h2 className="text-xl font-normal tracking-tight text-foreground sm:text-2xl">
              You may also like
            </h2>
            <div className="mt-5">
              <ProductGrid products={related} />
            </div>
          </section>
        )}
      </div>

      <RecentlyViewedSection excludeSlug={product.slug} />
    </>
  )
}
