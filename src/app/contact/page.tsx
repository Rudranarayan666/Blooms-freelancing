import type { Metadata } from 'next'
import Link from 'next/link'
import { Mail, MapPin, Phone } from 'lucide-react'
import { InstagramIcon, YoutubeIcon } from '@/components/shared/social-icons'
import { site, whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/config/site'
import { ContactForm } from '@/features/contact/components/contact-form'
import { MapEmbed } from '@/components/shared/map-embed'
import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { getSiteContent } from '@/server/services/catalog-service'

export const metadata: Metadata = {
  title: 'Contact Us — Bloom Blossom',
  description:
    "Get in touch with Bloom Blossom for handmade bouquets, hampers and custom gifts. Message us on WhatsApp, call, or email — we're happy to help.",
}

export default async function ContactPage() {
  const content = await getSiteContent()

  const contactItems = [
    {
      icon: Phone,
      label: 'Call studio',
      value: `+91 ${content.contactPhone}`,
      href: `tel:+91${content.contactPhone}`,
    },
    {
      icon: Mail,
      label: 'Email us',
      value: content.contactEmail,
      href: `mailto:${content.contactEmail}`,
    },
    {
      icon: MapPin,
      label: 'Thane boutique',
      value: content.contactAddress,
      href: content.mapsUrl || site.mapsUrl,
    },
  ]

  return (
    <>
      <SiteHeader />
      <main className="bg-white">
        <section className="bg-blush py-8 md:py-12">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-plum">
              CONTACT STUDIO
            </span>
            <h1 className="mt-1.5 text-2xl font-normal tracking-tight text-foreground sm:text-4xl">
              Let&apos;s craft something unforgettable
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
              Same-day flower bouquets across Mumbai &amp; Thane, or pan-India gift hampers.
              Message us directly and we will help you pick or customise your order.
            </p>
          </div>
        </section>

        <section className="mx-auto max-w-[1280px] px-3 py-10 sm:px-6 md:py-14 lg:px-10">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <h2 className="text-xl font-medium text-foreground">Send a quick inquiry</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Opens a pre-filled WhatsApp message directly with our boutique team.
              </p>
              <div className="mt-6">
                <ContactForm studioPhone={content.contactPhone} />
              </div>
            </div>

            <div className="flex flex-col gap-6 lg:col-span-6">
              <div className="border border-border bg-blush-soft p-6 md:p-7">
                <h2 className="text-xl font-medium text-foreground">Reach us directly</h2>
                <ul className="mt-5 flex flex-col gap-4">
                  {contactItems.map((item) => (
                    <li key={item.label}>
                      <Link
                        href={item.href}
                        className="group flex items-start gap-3.5"
                        target={item.icon === MapPin ? '_blank' : undefined}
                        rel={item.icon === MapPin ? 'noreferrer' : undefined}
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-plum shadow-xs">
                          <item.icon className="h-4 w-4" aria-hidden />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                            {item.label}
                          </span>
                          <span className="mt-0.5 block text-sm text-foreground [overflow-wrap:anywhere] group-hover:underline">
                            {item.value}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>

                <a
                  href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE, content.contactPhone)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-whatsapp px-6 text-sm font-medium text-white transition-transform hover:scale-[1.01]"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  Chat on WhatsApp
                </a>

                <div className="mt-5 flex items-center gap-2.5">
                  <Link
                    href={content.instagramUrl || site.socials.instagram}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Instagram"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-white text-foreground/80 transition-colors hover:border-foreground hover:text-foreground"
                  >
                    <InstagramIcon className="h-4 w-4" />
                  </Link>
                  <Link
                    href={content.youtubeUrl || site.socials.youtube}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="YouTube"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-white text-foreground/80 transition-colors hover:border-foreground hover:text-foreground"
                  >
                    <YoutubeIcon className="h-4 w-4" />
                  </Link>
                </div>
              </div>

              <div className="overflow-hidden border border-border">
                <MapEmbed src={content.mapEmbedUrl} className="h-64" />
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
