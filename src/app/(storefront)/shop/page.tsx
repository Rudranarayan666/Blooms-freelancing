import { Suspense } from 'react'
import type { Metadata } from 'next'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { PageHero } from '@/frontend/components/shared/page-hero'
import { ShopCatalog } from '@/frontend/features/catalog/components/shop-catalog'
import { RecentlyViewedSection } from '@/frontend/features/catalog/components/recently-viewed'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { getStaticCatalogSnapshot } from '@/frontend/lib/static-catalog'

export const metadata: Metadata = {
  title: 'All Products — Bloom Blossom',
  description:
    'Browse handmade bouquets, gift hampers, chocolate combos, and personalised gifts from Bloom Blossom.',
}

export default async function ShopPage() {
  const { products, categories, siteContent: content } = await getStaticCatalogSnapshot()

  return (
    <>
      <SiteHeader />
      <main id="main-content">
        <PageHero
          eyebrow="ALL COLLECTIONS"
          title="All Products"
          description="Handmade to order in our Thane boutique — filter by occasion, budget, or collection below."
          crumbs={[{ label: 'Home', href: '/' }, { label: 'All Products' }]}
        />
        <Suspense fallback={null}>
          <ShopCatalog key="all" products={products} categories={categories} studioPhone={content.contactPhone} />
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
