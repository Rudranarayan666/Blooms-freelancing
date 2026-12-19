import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { LiveProductDetail } from '@/frontend/features/catalog/components/live-product-view'
import { getStaticCatalogSnapshot } from '@/frontend/lib/static-catalog'
import type { Product } from '@/shared/types/catalog'

const FALLBACK_SLUG = 'catalog-sync'

export async function generateStaticParams() {
  const { products } = await getStaticCatalogSnapshot()
  const slugs = new Set([FALLBACK_SLUG, ...products.map((p) => p.slug)])
  return Array.from(slugs).map((slug) => ({ slug }))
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
  if (slug === FALLBACK_SLUG) {
    return { title: 'Gift Details — Bloom Blossom' }
  }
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
  const {
    products,
    categories: allCategories,
    siteContent: content,
    settings,
  } = await getStaticCatalogSnapshot()

  if (slug === FALLBACK_SLUG) {
    return (
      <>
        <SiteHeader />
        <main id="main-content" className="bg-white">
          <LiveProductDetail
            initialSlug={slug}
            initialProduct={null}
            initialCategories={allCategories}
            initialSettings={settings}
            contactPhone={content.contactPhone}
          />
        </main>
        <Footer />
        {content.showFloatingWhatsApp !== false && (
          <FloatingWhatsApp phone={content.contactPhone} />
        )}
      </>
    )
  }

  const product = products.find((p) => p.slug === slug) ?? null
  if (!product) notFound()

  const related = getRelatedFromSnapshot(products, product)

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="bg-white">
        <LiveProductDetail
          initialSlug={product.slug}
          initialProduct={product}
          initialRelated={related}
          initialCategories={allCategories}
          initialSettings={settings}
          contactPhone={content.contactPhone}
        />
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
            ...(product.ratingCount && product.ratingCount > 0 && product.ratingAvg
              ? {
                  aggregateRating: {
                    '@type': 'AggregateRating',
                    ratingValue: product.ratingAvg,
                    reviewCount: product.ratingCount,
                  },
                }
              : {}),
          }).replace(/</g, '\\u003c'),
        }}
      />
    </>
  )
}
