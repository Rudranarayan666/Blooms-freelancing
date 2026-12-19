import type { Metadata } from 'next'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { PageHero } from '@/frontend/components/shared/page-hero'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { HamperBuilderClient } from '@/frontend/features/catalog/components/hamper-builder-client'
import { getStaticCatalogSnapshot } from '@/frontend/lib/static-catalog'

export const metadata: Metadata = {
  title: 'Build a Custom Gift Combo — Bloom Blossom',
  description:
    'Combine in-stock bouquets, chocolates, and hampers with a live personalised gift card preview and transparent substitution choices.',
}

export default async function BuildHamperPage() {
  const {
    products,
    siteContent: content,
    settings,
    hamperConfigs: configs,
  } = await getStaticCatalogSnapshot()

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="bg-blush/50">
        <PageHero
          eyebrow="PERSONALISED GIFTING"
          title="Build your gift combo"
          description="Select a centerpiece, pair real in-stock treats, preview your printed message card, and add everything straight to your cart."
          crumbs={[{ label: 'Home', href: '/' }, { label: 'Build Hamper' }]}
        />

        <div className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10">
          <HamperBuilderClient
            products={products}
            configs={configs}
            initialCustomHamperEnabled={settings.customHamperEnabled !== false}
            studioPhone={content.contactPhone}
          />
        </div>
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
