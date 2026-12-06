import type { Metadata } from 'next'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { GiftFinderClient } from '@/features/catalog/components/gift-finder-client'
import { getProducts, getSiteContent } from '@/server/services/catalog-service'

export const metadata: Metadata = {
  title: 'Gift Finder — Bloom Blossom',
  description:
    'Find the right handmade bouquet or gift hamper by occasion, recipient, and budget in three simple steps.',
}

export const dynamic = 'force-dynamic'

export default async function GiftFinderPage() {
  const [products, content] = await Promise.all([getProducts(), getSiteContent()])

  return (
    <>
      <SiteHeader />
      <main className="bg-blush/50">
        <section className="bg-blush py-8 md:py-11">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-plum">
              GUIDED SELECTION
            </span>
            <h1 className="mt-1 text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
              Help me choose a gift
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground sm:text-[15px]">
              Pick the occasion, recipient, and budget — see real in-stock bouquets and hampers
              matched right away.
            </p>
          </div>
        </section>

        <div className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10">
          <GiftFinderClient products={products} />
        </div>
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
