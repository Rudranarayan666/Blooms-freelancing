import type { Metadata } from 'next'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { HamperBuilderClient } from '@/frontend/features/catalog/components/hamper-builder-client'
import { getProducts } from '@/backend/catalog/catalog-service'

export const metadata: Metadata = {
  title: 'Build a Custom Gift Combo — Bloom Blossom',
  description:
    'Combine in-stock bouquets, chocolates, and hampers with a live personalised gift card preview and transparent substitution choices.',
}

export const dynamic = 'force-dynamic'

export default async function BuildHamperPage() {
  const products = await getProducts()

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
          <HamperBuilderClient products={products} />
        </div>
      </main>
      <Footer />
      <FloatingWhatsApp />
    </>
  )
}
