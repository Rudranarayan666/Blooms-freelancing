import type { Metadata } from 'next'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { PageHero } from '@/frontend/components/shared/page-hero'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { GiftFinderClient } from '@/frontend/features/catalog/components/gift-finder-client'
import { getCategories, getProducts, getSiteContent } from '@/backend/catalog/catalog-service'

export const metadata: Metadata = {
  title: 'Gift Finder — Bloom Blossom',
  description:
    'Find the right handmade bouquet or gift hamper by occasion, recipient, price range, and collection filters.',
}

export const dynamic = 'force-dynamic'

export default async function GiftFinderPage() {
  const [products, categories, content] = await Promise.all([
    getProducts(),
    getCategories(),
    getSiteContent(),
  ])

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="bg-blush/50">
        <PageHero
          eyebrow="GUIDED SELECTION"
          title="Help me choose a gift"
          description="Pick occasion, recipient, price range, new or classic arrivals, and trending favourites matched accurately from our live catalog."
          crumbs={[{ label: 'Home', href: '/' }, { label: 'Gift Finder' }]}
        />

        <div className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10">
          <GiftFinderClient products={products} categories={categories} />
        </div>
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
