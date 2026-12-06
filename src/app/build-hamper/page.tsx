import type { Metadata } from 'next'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { HamperBuilderClient } from '@/features/catalog/components/hamper-builder-client'
import { getProducts, getSiteContent } from '@/server/services/catalog-service'

export const metadata: Metadata = {
  title: 'Build a Custom Gift Combo — Bloom Blossom',
  description:
    'Combine in-stock bouquets, chocolates, and hampers with a live personalised gift card preview and transparent substitution choices.',
}

export const dynamic = 'force-dynamic'

export default async function BuildHamperPage() {
  const [products, content] = await Promise.all([getProducts(), getSiteContent()])

  return (
    <>
      <SiteHeader />
      <main className="bg-blush/50">
        <section className="bg-blush py-8 md:py-11">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-plum">
              PERSONALISED GIFTING
            </span>
            <h1 className="mt-1 text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
              Build your gift combo
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground sm:text-[15px]">
              Select a centerpiece, pair real in-stock treats, preview your printed message card,
              and add everything straight to your cart.
            </p>
          </div>
        </section>

        <div className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10">
          <HamperBuilderClient products={products} studioPhone={content.contactPhone} />
        </div>
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
