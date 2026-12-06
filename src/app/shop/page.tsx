import { Suspense } from 'react'
import type { Metadata } from 'next'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { PageHero } from '@/components/shared/page-hero'
import { ShopCatalog } from '@/features/catalog/components/shop-catalog'
import { RecentlyViewedSection } from '@/features/catalog/components/recently-viewed'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { getProducts, getCategories, getSiteContent } from '@/server/services/catalog-service'

export const metadata: Metadata = {
  title: 'All Products — Bloom Blossom',
  description:
    'Browse handmade bouquets, gift hampers, chocolate combos, and personalised gifts from Bloom Blossom.',
}

export const dynamic = 'force-dynamic'

export default async function ShopPage() {
  const [products, categories, content] = await Promise.all([
    getProducts(),
    getCategories(),
    getSiteContent(),
  ])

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
