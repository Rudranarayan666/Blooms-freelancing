import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { Reveal } from '@/components/shared/reveal'
import { whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/config/site'
import { getSiteContent } from '@/server/services/catalog-service'
import { BackButton } from '@/components/shared/back-button'

export const metadata: Metadata = {
  title: 'Our Story — Bloom Blossom',
  description:
    "Bloom Blossom specialises in handcrafted bouquets, chocolate bouquets, money bouquets, customised gifts, hampers, and fresh flower arrangements — crafted in Thane and delivered with love.",
}

export default async function AboutPage() {
  const content = await getSiteContent()
  
  return (
    <>
      <SiteHeader />
      <main>
        <section className="bg-bg-alt">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:px-8 md:py-24">
            <Reveal>
              <div className="mb-6">
                <BackButton />
              </div>
              <span className="h-0.5 w-12 rounded-full bg-gold" />
              <h1 className="mt-4 font-serif text-4xl font-semibold tracking-tight text-foreground md:text-5xl text-balance">
                {content.aboutTitle}
              </h1>
              <p className="mt-6 text-base leading-relaxed text-foreground/85 text-pretty whitespace-pre-wrap">
                {content.aboutBody}
              </p>
              <p className="mt-6 font-serif text-xl italic text-brand">
                Crafted With Petals, Delivered With Love.
              </p>
              <a
                href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-8 inline-flex items-center gap-2 rounded-full bg-whatsapp px-6 py-3 text-sm font-medium text-white transition-transform hover:scale-105"
              >
                <WhatsAppIcon className="h-4 w-4" />
                Chat on WhatsApp
              </a>
            </Reveal>
            <Reveal delay={0.1}>
              <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-border shadow-soft-lg">
                <Image
                  src="/products/studio.png"
                  alt="Inside the Bloom Blossom boutique, arranging fresh bouquets"
                  fill
                  sizes="(max-width: 768px) 100vw, 50vw"
                  className="object-cover"
                />
              </div>
            </Reveal>
          </div>
        </section>

        {/* What we make */}
        <section className="mx-auto max-w-7xl px-4 py-16 md:px-8 md:py-24">
          <div className="grid gap-6 md:grid-cols-3 md:gap-8">
            {[
              {
                title: 'Handmade to Order',
                body: 'Nothing sits on a shelf. Every bouquet and hamper is crafted the moment you order, so it arrives fresh and personal.',
              },
              {
                title: 'For Every Occasion',
                body: 'Birthdays, anniversaries, proposals, weddings, and nikah ceremonies — we design gifts that fit the moment.',
              },
              {
                title: 'Order on WhatsApp',
                body: 'No complicated checkout. Message us, tell us what you love, and we handle the rest — usually replying within minutes.',
              },
            ].map((item, i) => (
              <Reveal key={item.title} delay={i * 0.08}>
                <div className="flex h-full flex-col gap-3 rounded-2xl border border-border bg-card p-6 shadow-soft">
                  <h3 className="font-serif text-xl font-medium text-foreground">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {item.body}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-12 flex justify-center">
            <Link
              href="/shop"
              className="rounded-full bg-brand px-6 py-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-brand-dark"
            >
              Explore Our Collection
            </Link>
          </Reveal>
        </section>
      </main>
      <Footer />
      <FloatingWhatsApp />
    </>
  )
}
