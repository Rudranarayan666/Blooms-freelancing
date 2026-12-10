import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { PageHero } from '@/frontend/components/shared/page-hero'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { DEFAULT_WHATSAPP_MESSAGE, whatsappLink } from '@/shared/config/site'
import { Sparkles } from 'lucide-react'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { getSiteContent } from '@/backend/catalog/catalog-service'

export const metadata: Metadata = {
  title: 'Our Story — Bloom Blossom',
  description:
    'Bloom Blossom specialises in handcrafted bouquets, chocolate bouquets, money bouquets, customised gifts, hampers, and fresh flower arrangements — crafted in Thane and delivered with love.',
}

export const dynamic = 'force-dynamic'

const DEFAULT_HIGHLIGHTS = [
  {
    title: 'Handmade to Order',
    body: 'Nothing sits on a shelf. Every bouquet and hamper is crafted the moment your prepaid order is confirmed.',
  },
  {
    title: 'For Every Occasion',
    body: 'Birthdays, anniversaries, proposals, weddings, and nikah ceremonies — curated bouquets and hampers designed for the moment.',
  },
  {
    title: 'Direct Studio Care',
    body: 'Message our Thane team on WhatsApp for custom ribbon themes, colour requests, or express Mumbai delivery slots.',
  },
]

export default async function AboutPage() {
  const content = await getSiteContent()
  const highlights =
    content.aboutHighlights && content.aboutHighlights.length > 0
      ? content.aboutHighlights
      : DEFAULT_HIGHLIGHTS

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="bg-white">
        <PageHero
          eyebrow="OUR THANE BOUTIQUE"
          title={content.aboutTitle}
          description={content.heroSubtext}
          crumbs={[{ label: 'Home', href: '/' }, { label: 'About Us' }]}
        />

        <section className="bg-blush/50 py-10 md:py-16">
          <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-3 sm:px-6 md:grid-cols-2 lg:px-10">
            <div>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/85 sm:text-[15px] text-pretty">
                {content.aboutBody}
              </p>
              <p className="mt-5 text-base font-bold text-plum">
                {content.promiseFooter && !content.promiseFooter.toLowerCase().includes('crafted with petals')
                  ? content.promiseFooter
                  : 'Unique Gifts. Special Moments. ♡'}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href="/shop"
                  className="inline-flex h-11 items-center justify-center rounded-full bg-foreground px-7 text-sm font-medium text-white transition-colors hover:bg-black/85"
                >
                  Explore Store
                </Link>
                <a
                  href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE, content.contactPhone)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-whatsapp px-6 text-sm font-medium text-white transition-transform hover:scale-[1.02]"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  Chat on WhatsApp
                </a>
              </div>
            </div>

            <div className="relative aspect-[4/5] w-full overflow-hidden border border-border bg-blush-soft">
              {content.heroImage ? (
                <Image
                  src={content.heroImage}
                  alt="Inside the Bloom Blossom boutique, arranging fresh bouquets"
                  fill
                  unoptimized={isUnoptimizedImageSrc(content.heroImage)}
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-8 text-center text-plum/70">
                  <Sparkles className="h-10 w-10" strokeWidth={1.3} />
                  <span className="text-xs font-semibold uppercase tracking-[0.12em]">
                    Bloom Blossom Studio · Mumbra Kausa
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1280px] px-3 py-12 sm:px-6 md:py-16 lg:px-10">
          <div className="grid gap-6 md:grid-cols-3">
            {highlights.map((item) => (
              <div key={item.title} className="flex h-full flex-col gap-2.5 border border-border bg-blush-soft p-6">
                <h2 className="text-lg font-bold text-foreground">{item.title}</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">{item.body}</p>
              </div>
            ))}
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
