import Link from 'next/link'
import { MapPin } from 'lucide-react'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { Hero } from '@/features/catalog/components/hero'
import { CategoryChips } from '@/features/catalog/components/category-chips'
import { ProductGrid } from '@/features/catalog/components/product-grid'
import { SectionHeading } from '@/components/shared/section-heading'
import { Testimonials } from '@/features/catalog/components/testimonials'
import { MapEmbed } from '@/components/shared/map-embed'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { Reveal } from '@/components/shared/reveal'
import { getBestSellers, getCategories, getSiteContent } from '@/server/services/catalog-service'
import { site } from '@/config/site'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const [bestSellers, categories, content] = await Promise.all([
    getBestSellers(),
    getCategories(),
    getSiteContent(),
  ])

  return (
    <>
      <SiteHeader />
      <main>
        <Hero headline={content.heroHeadline} subtext={content.heroSubtext} banners={content.banners} />

        {/* Category chips */}
        <section className="border-b border-border bg-background py-5">
          <Reveal delay={0.1}>
            <CategoryChips categories={categories} />
          </Reveal>
        </section>

        {/* Best sellers */}
        <section className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-28">
          <Reveal>
            <SectionHeading
              title="Our Best Sellers"
              subtitle="The bouquets and hampers our customers keep coming back for."
            />
          </Reveal>
          <Reveal delay={0.2} className="mt-10 md:mt-14">
            <ProductGrid products={bestSellers} />
          </Reveal>
          <Reveal className="mt-10 flex justify-center">
            <Link
              href="/shop"
              className="rounded-full border border-brand px-6 py-3 text-sm font-medium text-brand transition-colors hover:bg-brand hover:text-primary-foreground"
            >
              View Full Collection
            </Link>
          </Reveal>
        </section>

        {/* Testimonials */}
        <section className="bg-bg-alt py-16 md:py-28">
          <div className="mx-auto max-w-7xl px-4 md:px-8">
            <Reveal>
              <SectionHeading
                title="Loved by Our Customers"
                subtitle="Real orders, real smiles — straight from our Instagram community."
              />
            </Reveal>
            <Reveal delay={0.2} className="mt-10 md:mt-14">
              <Testimonials />
            </Reveal>
          </div>
        </section>

        {/* Location & delivery */}
        <section className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-28">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <Reveal>
              <span className="h-0.5 w-12 rounded-full bg-gold" />
              <h2 className="mt-3 font-serif text-3xl font-semibold tracking-tight text-foreground md:text-4xl text-balance">
                Visit Our Boutique
              </h2>
              <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground text-pretty">
                Every bouquet is handcrafted at our Thane boutique before it heads out for
                delivery. Drop by, or let us bring it to your doorstep.
              </p>
              <p className="mt-6 flex items-start gap-2 text-sm text-foreground/85">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-brand" strokeWidth={1.5} />
                {site.address}
              </p>
              <a
                href={site.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex rounded-full bg-brand px-6 py-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-brand-dark"
              >
                Get Directions
              </a>
            </Reveal>
            <Reveal delay={0.1}>
              <MapEmbed className="h-72 md:h-96" />
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Fresh flower bouquets currently deliver within Mumbai &amp; nearby areas.
                Hampers and gift boxes ship across India.
              </p>
            </Reveal>
          </div>
        </section>
      </main>
      <Footer />
      <FloatingWhatsApp />
    </>
  )
}
