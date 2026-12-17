import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { ProductGallery } from '@/frontend/features/catalog/components/product-gallery'
import { ProductGrid } from '@/frontend/features/catalog/components/product-grid'
import { ShareProductButton } from '@/frontend/features/catalog/components/share-product-button'
import { ProductReviews } from '@/frontend/features/catalog/components/product-reviews'
import {
  RecentlyViewedSection,
  RecordRecentlyViewed,
} from '@/frontend/features/catalog/components/recently-viewed'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { AddToCart } from '@/frontend/features/cart/components/add-to-cart'
import { ProductWishlistButton } from '@/frontend/features/wishlist/components/product-wishlist-button'
import { getStaticCatalogSnapshot } from '@/frontend/lib/static-catalog'
import { formatPrice, getDiscountInfo } from '@/frontend/lib/format'
import { DEFAULT_PRODUCT_IMAGE, whatsappLink, productInquiryMessage } from '@/shared/config/site'
import type { Product } from '@/shared/types/catalog'

export async function generateStaticParams() {
  const { products } = await getStaticCatalogSnapshot()
  if (products.length === 0) {
    return [{ slug: 'catalog-sync' }]
  }
  return products.map((p) => ({ slug: p.slug }))
}

function getRelatedFromSnapshot(allProducts: Product[], product: Product, limit = 4): Product[] {
  const primary = product.categories[0]
  const matches = allProducts.filter((p) => p.slug !== product.slug && p.categories.includes(primary))
  if (matches.length >= limit) return matches.slice(0, limit)
  const fallback = allProducts.filter(
    (p) => p.slug !== product.slug && !matches.some((m) => m.slug === p.slug),
  )
  return [...matches, ...fallback].slice(0, limit)
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const { products } = await getStaticCatalogSnapshot()
  const product = products.find((p) => p.slug === slug) ?? null
  if (!product) return { title: 'Product — Bloom Blossom' }
  const title = product.seoTitle || `${product.name} — Bloom Blossom`
  const description = product.seoDescription || product.description
  const primaryImage = product.images?.[0]
  return {
    title,
    description,
    alternates: { canonical: `/product/${product.slug}` },
    openGraph: {
      title,
      description,
      type: 'website',
      url: `/product/${product.slug}`,
      ...(primaryImage ? { images: [{ url: primaryImage, alt: product.name }] } : {}),
    },
  }
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const { products, categories: allCategories, siteContent: content, settings } = await getStaticCatalogSnapshot()
  const product = products.find((p) => p.slug === slug) ?? null
  if (!product) notFound()

  const related = getRelatedFromSnapshot(products, product)
  const reviewData = {
    reviews: [],
    average: product.ratingAvg ?? 0,
    count: product.ratingCount ?? 0,
  }
  const categoryMap = new Map(allCategories.map((c) => [c.slug, c]))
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
    (product.shippingType !== 'pan-india' &&
      product.categories.some((c) => ['real', 'single-rose', 'cake'].includes(c)))

  return (
    <>
      <SiteHeader />
      <RecordRecentlyViewed product={product} />
      <main id="main-content" className="bg-white">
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
                  href={whatsappLink(productInquiryMessage(product.name), content.contactPhone)}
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
            initialReviews={reviewData.reviews}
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
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: product.name,
            description: product.seoDescription || product.description,
            image: (product.images || []).slice(0, 6),
            sku: product.sku || product.slug,
            brand: { '@type': 'Brand', name: 'Bloom Blossom' },
            offers: {
              '@type': 'Offer',
              priceCurrency: 'INR',
              price: product.price,
              availability: product.inStock
                ? 'https://schema.org/InStock'
                : 'https://schema.org/OutOfStock',
            },
            ...(reviewData.count > 0 && reviewData.average > 0
              ? {
                  aggregateRating: {
                    '@type': 'AggregateRating',
                    ratingValue: reviewData.average,
                    reviewCount: reviewData.count,
                  },
                }
              : {}),
          }).replace(/</g, '\\u003c'),
        }}
      />
    </>
  )
}
