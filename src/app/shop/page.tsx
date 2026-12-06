import { Suspense } from 'react'
import type { Metadata } from 'next'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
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
      <main>
        <section className="bg-blush py-8 md:py-11">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <h1 className="text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
              All Products
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground sm:text-[15px]">
              Handmade to order in our Thane boutique — filter by occasion, budget, or collection
              below.
            </p>
          </div>
        </section>
        <Suspense fallback={null}>
          <ShopCatalog products={products} categories={categories} studioPhone={content.contactPhone} />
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
