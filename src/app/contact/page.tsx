import type { Metadata } from "next"
import Link from "next/link"
import { Mail, MapPin, Phone } from "lucide-react"
import { InstagramIcon, YoutubeIcon } from "@/components/shared/social-icons"
import { site, whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from "@/config/site"
import { ContactForm } from "@/features/contact/components/contact-form"
import { MapEmbed } from "@/components/shared/map-embed"
import { SectionHeading } from "@/components/shared/section-heading"
import { WhatsAppIcon } from "@/components/shared/whatsapp-icon"
import { BackButton } from "@/components/shared/back-button"

export const metadata: Metadata = {
  title: "Contact Us",
  description:
    "Get in touch with Bloom Blossom for handmade bouquets, hampers and custom gifts. Message us on WhatsApp, call, or email — we're happy to help.",
}

import { getSiteContent } from "@/server/services/catalog-service"

export default async function ContactPage() {
  const content = await getSiteContent()

  const contactItems = [
    {
      icon: Phone,
      label: "Call us",
      value: `+91 ${content.contactPhone}`,
      href: `tel:+91${content.contactPhone}`,
    },
    {
      icon: Mail,
      label: "Email us",
      value: content.contactEmail,
      href: `mailto:${content.contactEmail}`,
    },
    {
      icon: MapPin,
      label: "Visit us",
      value: content.contactAddress,
      href: site.mapsUrl,
    },
  ]

  return (
    <div className="bg-background">
      <section className="border-b border-border bg-secondary/40">
        <div className="mx-auto max-w-6xl px-4 py-14 text-center md:py-20 relative">
          <div className="absolute left-4 top-14 md:top-20">
            <BackButton />
          </div>
          <p className="font-serif text-sm uppercase tracking-[0.25em] text-primary">Contact</p>
          <h1 className="mt-3 text-balance font-serif text-4xl text-foreground md:text-5xl">
            {"Let's create something beautiful"}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-pretty leading-relaxed text-muted-foreground">
            Whether it&apos;s a last-minute surprise or a custom hamper, our team is a message away. Reach out and
            we&apos;ll help you pick the perfect gift.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14 md:py-20">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading subtitle="Say hello" title="Send us a message" center={false} />
            <div className="mt-8">
              <ContactForm />
            </div>
          </div>

          <div className="flex flex-col gap-6">
            <div className="rounded-2xl border border-border bg-card p-6 md:p-8">
              <h3 className="font-serif text-xl text-foreground">Reach us directly</h3>
              <ul className="mt-6 flex flex-col gap-5">
                {contactItems.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      className="group flex items-start gap-4"
                      target={item.icon === MapPin ? "_blank" : undefined}
                      rel={item.icon === MapPin ? "noreferrer" : undefined}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <item.icon className="h-5 w-5" aria-hidden />
                      </span>
                      <span>
                        <span className="block text-xs uppercase tracking-widest text-muted-foreground">
                          {item.label}
                        </span>
                        <span className="mt-1 block text-foreground transition-colors group-hover:text-primary">
                          {item.value}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>

              <a
                href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE)}
                target="_blank"
                rel="noreferrer"
                className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-6 py-3 font-medium text-white transition-transform hover:scale-[1.02]"
              >
                <WhatsAppIcon className="h-5 w-5" />
                Chat on WhatsApp
              </a>

              <div className="mt-6 flex items-center gap-3">
                <Link
                  href={site.socials.instagram}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Instagram"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  <InstagramIcon className="h-5 w-5" />
                </Link>
                <Link
                  href={site.socials.youtube}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="YouTube"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  <YoutubeIcon className="h-5 w-5" />
                </Link>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border">
              <MapEmbed />
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
