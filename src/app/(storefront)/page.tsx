import Link from 'next/link'
import { MapPin } from 'lucide-react'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { SectionHeading } from '@/frontend/components/shared/section-heading'
import { MapEmbed } from '@/frontend/components/shared/map-embed'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { LiveStorefrontHome } from '@/frontend/features/catalog/components/live-storefront-home'
import { Testimonials } from '@/frontend/features/catalog/components/testimonials'
import { getStaticCatalogSnapshot } from '@/frontend/lib/static-catalog'
import { safeExternalHttpsUrl, site } from '@/shared/config/site'

export default async function HomePage() {
  const {
    products: allProducts,
    categories,
    siteContent: content,
    settings,
  } = await getStaticCatalogSnapshot()

  return (
    <>
      <SiteHeader />
      <main id="main-content">
        <LiveStorefrontHome
          initialProducts={allProducts}
          initialCategories={categories}
          content={content}
          settings={settings}
        />

        {/* 7. Soft Pink Brand Story Panel ("Our Promise to You ♡") */}
        <section className="bg-blush pb-10 pt-2 md:pb-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <div className="rounded-xl bg-gradient-to-b from-[#f8dce8] to-[#fbeaf1] px-6 py-12 text-center text-plum sm:px-10 md:py-16">
              <h2 className="text-2xl font-bold tracking-tight text-plum sm:text-[26px]">
                {content.promiseTitle || 'Our Promise to You ♡'}
              </h2>
              <span
                aria-hidden="true"
                className="mx-auto mt-3 block h-[2px] w-[70px] bg-[#b63770]"
              />
              <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-plum/90 sm:text-[15px]">
                {content.heroHeadline} {content.heroSubtext}
              </p>
              <p className="mx-auto mt-3 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-plum/90 sm:text-[15px]">
                {content.promiseBody ||
                  'Every bouquet and hamper is handcrafted at our Mumbra Kausa, Thane studio — with fresh bouquet delivery across Mumbai & Thane in 24–48 hours (same-day on request via WhatsApp), and safe pan-India dispatch for hampers and keepsake gifts.'}
              </p>
              <p className="mx-auto mt-4 text-sm font-bold text-plum sm:text-[15px]">
                {content.promiseFooter && !content.promiseFooter.toLowerCase().includes('crafted with petals')
                  ? content.promiseFooter
                  : 'Unique Gifts. Special Moments. ♡'}
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/shop"
                  className="inline-flex min-h-[42px] items-center justify-center rounded-full bg-white px-7 py-2.5 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-blush-soft"
                >
                  Explore Store
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 8. Boutique Standards, Instagram Community & Thane Studio (#FFFFFF band) */}
        <section className="border-t border-border/60 bg-white py-10 md:py-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            {settings.showTestimonials !== false && (
              <>
                <SectionHeading
                  title="Why Craft With Bloom Blossom"
                  subtitle="honest handmade quality, transparent substitutions and direct studio care"
                />
                <div className="mt-6">
                  <Testimonials
                    instagramUrl={content.instagramUrl}
                    pillars={content.trustPillars}
                  />
                </div>
              </>
            )}

            <div
              className={
                settings.showTestimonials !== false
                  ? 'mt-12 grid items-center gap-8 border-t border-border/70 pt-10 lg:grid-cols-2'
                  : 'grid items-center gap-8 lg:grid-cols-2'
              }
            >
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                  Visit Our Thane Boutique
                </h2>
                <p className="mt-2.5 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                  Every bouquet is freshly arranged at our boutique before heading out. Drop in
                  or message us on WhatsApp for custom colours and urgent same-day orders.
                </p>
                <p className="mt-4 flex items-start gap-2 text-sm text-foreground/90">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-plum" strokeWidth={1.6} />
                  {content.contactAddress || site.address}
                </p>
                <a
                  href={safeExternalHttpsUrl(content.mapsUrl, site.mapsUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex min-h-[40px] items-center justify-center rounded-full bg-foreground px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-black/85"
                >
                  Get Directions
                </a>
              </div>
              <div>
                <MapEmbed
                  src={content.mapEmbedUrl}
                  directionsUrl={content.mapsUrl}
                  className="h-72 md:h-80"
                />
                <p className="mt-2.5 text-center text-xs text-muted-foreground">
                  Fresh flower bouquets deliver within Mumbai &amp; nearby areas. Hampers ship across India.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
