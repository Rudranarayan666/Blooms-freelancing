import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Phone, ChevronRight } from 'lucide-react'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { ProductGallery } from '@/features/catalog/components/product-gallery'
import { ProductGrid } from '@/features/catalog/components/product-grid'
import { SectionHeading } from '@/components/shared/section-heading'
import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { BackButton } from '@/components/shared/back-button'
import { AddToCart } from '@/features/cart/components/add-to-cart'
import {
  getProductBySlug,
  getRelatedProducts,
  getCategories,
  getProducts,
} from '@/server/services/catalog-service'
import { formatPrice } from '@/lib/format'
import { site, whatsappLink, productInquiryMessage } from '@/config/site'

export async function generateStaticParams() {
  const products = await getProducts()
  return products.map((p) => ({ slug: p.slug }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const product = await getProductBySlug(slug)
  if (!product) return { title: 'Product — Bloom Blossom' }
  return {
    title: product.seoTitle || `${product.name} — Bloom Blossom`,
    description: product.seoDescription || product.description,
  }
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const product = await getProductBySlug(slug)
  if (!product) notFound()

  const [related, allCategories] = await Promise.all([
    getRelatedProducts(product),
    getCategories(),
  ])
  const categoryMap = new Map(allCategories.map((c) => [c.slug, c]))
  const availabilityLabel =
    product.availability === 'in-stock' ? 'In Stock' : 'Made to Order'

  const hasDiscount = product.originalPrice && product.originalPrice > product.price
  const discountPercent = hasDiscount
    ? Math.round(((product.originalPrice! - product.price) / product.originalPrice!) * 100)
    : 0
  const isOutOfStock = product.inStock === false

  return (
    <>
      <SiteHeader />
      <main>
        <div className="mx-auto max-w-7xl px-4 py-8 md:px-8 md:py-12">
          {/* Breadcrumb */}
          <nav className="mb-6 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            <Link href="/" className="hover:text-brand">
              Home
            </Link>
            <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            <Link href="/shop" className="hover:text-brand">
              Shop
            </Link>
            <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            <span className="text-foreground">{product.name}</span>
          </nav>

          <BackButton />

          <div className="mt-8 grid gap-10 lg:grid-cols-2 lg:gap-14">
            <ProductGallery images={product.images} name={product.name} />

            <div className="flex flex-col">
              {/* Category tags */}
              <div className="mb-3 flex flex-wrap gap-2">
                {product.categories.map((c) => {
                  const cat = categoryMap.get(c)
                  if (!cat) return null
                  return (
                    <Link
                      key={c}
                      href={`/shop/${cat.slug}`}
                      className="rounded-full bg-blush px-3 py-1 text-xs font-medium text-secondary-foreground transition-colors hover:bg-brand hover:text-primary-foreground"
                    >
                      {cat.label}
                    </Link>
                  )
                })}
              </div>

              <h1 className="font-serif text-3xl font-semibold leading-tight tracking-tight text-foreground md:text-4xl text-balance">
                {product.name}
              </h1>

              <div className="mt-4 flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-2xl font-semibold text-cta">
                    {formatPrice(product.price)}
                  </span>
                  {hasDiscount && (
                    <span className="text-lg text-muted-foreground line-through">
                      {formatPrice(product.originalPrice!)}
                    </span>
                  )}
                </div>
                
                {hasDiscount && !isOutOfStock && (
                  <span className="rounded-full bg-red-500/10 px-3 py-1 text-xs font-bold text-red-600">
                    {discountPercent}% OFF
                  </span>
                )}

                {isOutOfStock ? (
                  <span className="rounded-full bg-zinc-800/10 px-3 py-1 text-xs font-medium text-zinc-800">
                    Out of Stock
                  </span>
                ) : (
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      product.availability === 'in-stock'
                        ? 'bg-whatsapp/15 text-[#1a8a48]'
                        : 'bg-gold/20 text-brand-dark'
                    }`}
                  >
                    {availabilityLabel}
                  </span>
                )}
              </div>

              <p className="mt-5 text-base leading-relaxed text-foreground/85 text-pretty">
                {product.description}
              </p>

              <div className="mt-8">
                {isOutOfStock ? (
                  <button
                    disabled
                    className="flex w-full items-center justify-center gap-2 rounded-full border border-muted bg-muted px-8 py-3.5 text-base font-semibold text-muted-foreground cursor-not-allowed"
                  >
                    Out of Stock
                  </button>
                ) : (
                  <AddToCart
                    slug={product.slug}
                    name={product.name}
                    price={product.price}
                    image={product.images[0] || '/products/red-rose-bouquet.png'}
                  />
                )}
              </div>

              {product.productDetails && product.productDetails.length > 0 && (
                <div className="mt-8 border-t border-border pt-6">
                  <h3 className="font-serif text-lg font-medium text-foreground">
                    Product Details
                  </h3>
                  <ul className="mt-4 list-inside list-disc space-y-2 text-sm text-foreground/80">
                    {product.productDetails.map((detail, idx) => (
                      <li key={idx}>{detail}</li>
                    ))}
                  </ul>
                </div>
              )}

              {product.pleaseNote && (
                <div className="mt-6 rounded-2xl border border-border bg-muted/60 p-4 text-sm leading-relaxed text-muted-foreground">
                  <p className="font-semibold text-foreground/90">Please note:</p>
                  <p className="mt-1">{product.pleaseNote}</p>
                </div>
              )}

              <div className="mt-6 rounded-2xl border border-border bg-muted/60 p-4 text-sm leading-relaxed text-muted-foreground">
                Handmade to order in our Thane boutique. Message us on WhatsApp for
                customisation, colour options, and delivery details.
              </div>
            </div>
          </div>

          {/* Related */}
          {related.length > 0 && (
            <section className="mt-20 md:mt-28">
              <SectionHeading title="You May Also Like" center={false} />
              <div className="mt-8">
                <ProductGrid products={related} />
              </div>
            </section>
          )}
        </div>
      </main>
      <Footer />
      <FloatingWhatsApp />
    </>
  )
}
