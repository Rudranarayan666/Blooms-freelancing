import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/config/site'
import { getSiteContent } from '@/server/services/catalog-service'

export const metadata: Metadata = {
  title: 'Our Story — Bloom Blossom',
  description:
    'Bloom Blossom specialises in handcrafted bouquets, chocolate bouquets, money bouquets, customised gifts, hampers, and fresh flower arrangements — crafted in Thane and delivered with love.',
}

export default async function AboutPage() {
  const content = await getSiteContent()

  return (
    <>
      <SiteHeader />
      <main className="bg-white">
        <section className="bg-blush py-10 md:py-16">
          <div className="mx-auto grid max-w-[1280px] items-center gap-10 px-3 sm:px-6 md:grid-cols-2 lg:px-10">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-plum">
                OUR THANE BOUTIQUE
              </span>
              <h1 className="mt-2 text-3xl font-normal tracking-tight text-foreground md:text-4xl text-balance">
                {content.aboutTitle}
              </h1>
              <p className="mt-5 whitespace-pre-wrap text-sm leading-relaxed text-foreground/85 sm:text-[15px] text-pretty">
                {content.aboutBody}
              </p>
              <p className="mt-5 text-base font-bold text-plum">
                Crafted With Petals, Delivered With Love. ♡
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

            <div className="relative aspect-[4/5] w-full overflow-hidden border border-border bg-white">
              <Image
                src="/products/studio.png"
                alt="Inside the Bloom Blossom boutique, arranging fresh bouquets"
                fill
                sizes="(max-width: 768px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1280px] px-3 py-12 sm:px-6 md:py-16 lg:px-10">
          <div className="grid gap-6 md:grid-cols-3">
            {[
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
            ].map((item) => (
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
