import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { PageHero } from '@/frontend/components/shared/page-hero'
import { ShopCatalog } from '@/frontend/features/catalog/components/shop-catalog'
import { RecentlyViewedSection } from '@/frontend/features/catalog/components/recently-viewed'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { getStaticCatalogSnapshot } from '@/frontend/lib/static-catalog'

const VIRTUAL_COLLECTIONS: Record<string, { name: string; blurb: string }> = {
  'best-seller': {
    name: 'Popular Picks',
    blurb: 'Customer favourites, bestselling hampers, bouquets and keepsakes curated from Bloom Blossom.',
  },
  real: {
    name: 'Fresh Flowers',
    blurb: 'Handcrafted seasonal fresh flower bouquets available across Mumbai & Thane.',
  },
  artificial: {
    name: 'Keepsake Flowers',
    blurb: 'Long-lasting satin roses, handmade mini bouquets and floral gajras that stay vibrant.',
  },
  hamper: {
    name: 'Gift Hampers',
    blurb: 'Thoughtfully curated hampers combining bouquets, chocolates, jewellery and keepsake accents.',
  },
  chocolate: {
    name: 'Chocolate Bouquets',
    blurb: 'Sweet bouquet arrangements crafted with popular chocolates for birthdays and celebrations.',
  },
  'wedding-nikah': {
    name: 'Wedding & Nikah',
    blurb: 'Elegant bridal floral hampers, satin rose gifts and Nikah keepsakes crafted by our studio.',
  },
}

export async function generateStaticParams() {
  const { categories } = await getStaticCatalogSnapshot()
  const slugs = new Set([
    ...Object.keys(VIRTUAL_COLLECTIONS),
    ...categories.map((c) => c.slug),
  ])
  return Array.from(slugs).map((category) => ({ category }))
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>
}): Promise<Metadata> {
  const { category } = await params
  const { categories } = await getStaticCatalogSnapshot()
  const cat = categories.find((c) => c.slug === category) ?? null
  const fallback = VIRTUAL_COLLECTIONS[category]
  if (!cat && !fallback) return { title: 'Collection — Bloom Blossom' }
  return {
    title: cat?.seoTitle || `${cat?.name ?? fallback!.name} — Bloom Blossom`,
    description: cat?.seoDescription || cat?.blurb || fallback!.blurb,
  }
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>
}) {
  const { category } = await params
  const { products, categories, siteContent: content } = await getStaticCatalogSnapshot()
  const cat = categories.find((c) => c.slug === category) ?? null
  const virtual = !cat ? VIRTUAL_COLLECTIONS[category] : undefined
  if (!cat && !virtual) notFound()

  const displayName = cat?.name ?? virtual!.name
  const displayBlurb = cat?.blurb ?? virtual!.blurb
  const resolvedProducts =
    !cat && category === 'best-seller'
      ? (() => {
          const tagged = products.filter((p) => p.bestSeller || p.categories.includes('best-seller'))
          return tagged.length > 0 ? tagged : products.filter((p) => p.inStock !== false)
        })()
      : products
  const resolvedInitialCategory = !cat && category === 'best-seller' ? null : (cat?.slug ?? category)

  return (
    <>
      <SiteHeader />
      <main id="main-content">
        <PageHero
          eyebrow="COLLECTION"
          title={displayName}
          description={displayBlurb}
          crumbs={[
            { label: 'Home', href: '/' },
            { label: 'All Products', href: '/shop' },
            { label: displayName },
          ]}
        />

        <Suspense fallback={null}>
          <ShopCatalog
            key={cat?.slug ?? category}
            products={resolvedProducts}
            categories={categories}
            studioPhone={content.contactPhone}
            initialCategory={resolvedInitialCategory}
          />
        </Suspense>

        <RecentlyViewedSection />
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
