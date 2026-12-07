import Link from 'next/link'
import type { Metadata } from 'next'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { PageHero } from '@/frontend/components/shared/page-hero'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { HamperBuilderClient } from '@/frontend/features/catalog/components/hamper-builder-client'
import { getProducts, getSiteContent } from '@/backend/catalog/catalog-service'
import { getActiveHamperConfigs } from '@/backend/catalog/hamper-service'
import { getSiteSettings } from '@/backend/catalog/pricing-service'
import { whatsappLink } from '@/shared/config/site'

export const metadata: Metadata = {
  title: 'Build a Custom Gift Combo — Bloom Blossom',
  description:
    'Combine in-stock bouquets, chocolates, and hampers with a live personalised gift card preview and transparent substitution choices.',
}

export const dynamic = 'force-dynamic'

export default async function BuildHamperPage() {
  const [products, content, settings, configs] = await Promise.all([
    getProducts(),
    getSiteContent(),
    getSiteSettings(),
    getActiveHamperConfigs(),
  ])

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
          {settings.customHamperEnabled === false ? (
            <div className="mx-auto max-w-xl border border-border bg-white p-8 text-center">
              <p className="text-base font-medium text-foreground">
                Custom combo building is temporarily paused while we update seasonal stock.
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                Browse ready-to-order hampers or message our studio on WhatsApp for custom gifting.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Link
                  href="/shop/hamper"
                  className="inline-flex h-10 items-center justify-center rounded-full bg-foreground px-6 text-xs font-medium text-white"
                >
                  Browse Gift Hampers
                </Link>
                <a
                  href={whatsappLink(
                    "Hi Bloom Blossom! I'd like help putting together a custom gift hamper.",
                    content.contactPhone,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center rounded-full border border-foreground px-6 text-xs font-medium text-foreground"
                >
                  Chat on WhatsApp
                </a>
              </div>
            </div>
          ) : (
            <HamperBuilderClient
              products={products}
              configs={configs}
              studioPhone={content.contactPhone}
            />
          )}
        </div>
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
