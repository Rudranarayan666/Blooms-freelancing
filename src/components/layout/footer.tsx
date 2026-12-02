import Link from 'next/link'
import Image from 'next/image'
import { MapPin, Phone, Mail } from 'lucide-react'
import { InstagramIcon, YoutubeIcon } from '@/components/shared/social-icons'
import { site } from '@/config/site'
import { policies } from '@/config/policies'
import { getSiteContent } from '@/server/services/catalog-service'

const shopLinks = [
  { label: 'Best Sellers', href: '/shop/best-seller' },
  { label: 'Hampers', href: '/shop/hamper' },
  { label: 'Chocolate Bouquets', href: '/shop/chocolate' },
  { label: 'Wedding Specials', href: '/shop/wedding-nikah' },
]

const companyLinks = [
  { label: 'About Us', href: '/about' },
  { label: 'Contact', href: '/contact' },
  { label: 'Need Help?', href: '/contact' },
]

export async function Footer() {
  const content = await getSiteContent()

  return (
    <footer className="border-t border-border bg-bg-alt">
      <div className="mx-auto max-w-7xl px-4 py-14 md:px-8 md:py-16">
        {/* Signature mark */}
        <div className="flex flex-col items-center text-center">
          <Image
            src="/logo/bloom-blossom-logo.png"
            alt="Bloom Blossom logo"
            width={72}
            height={72}
            sizes="72px"
            className="h-16 w-16 rounded-full object-cover"
          />
          <p className="mt-3 font-serif text-2xl font-semibold text-foreground">
            Bloom Blossom
          </p>
          <p className="mt-1 font-serif text-base italic text-brand">
            {site.tagline}
          </p>
        </div>

        <div className="mt-12 grid grid-cols-2 gap-8 md:grid-cols-4">
          <div>
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
              Shop
            </h3>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {shopLinks.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="transition-colors hover:text-brand">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
              Company
            </h3>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {companyLinks.map((l) => (
                <li key={l.label}>
                  <Link href={l.href} className="transition-colors hover:text-brand">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
              Policies
            </h3>
            <ul className="space-y-2 text-sm text-muted-foreground">
              {policies.map((p) => (
                <li key={p.slug}>
                  <Link
                    href={`/policies/${p.slug}`}
                    className="transition-colors hover:text-brand"
                  >
                    {p.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-foreground">
              Get in Touch
            </h3>
            <ul className="space-y-3 text-sm text-muted-foreground">
              <li className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                <span>{content.contactAddress}</span>
              </li>
              <li className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                <a href={`tel:+91${content.contactPhone}`} className="hover:text-brand">
                  +91 {content.contactPhone}
                </a>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                <a href={`mailto:${content.contactEmail}`} className="break-all hover:text-brand">
                  {content.contactEmail}
                </a>
              </li>
            </ul>
            <div className="mt-4 flex items-center gap-3">
              <a
                href={site.socials.instagram}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground/70 transition-colors hover:border-brand hover:text-brand"
              >
                <InstagramIcon className="h-4 w-4" />
              </a>
              <a
                href={site.socials.youtube}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="YouTube"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground/70 transition-colors hover:border-brand hover:text-brand"
              >
                <YoutubeIcon className="h-4 w-4" />
              </a>
              <a
                href={site.socials.maps}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Google Maps"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground/70 transition-colors hover:border-brand hover:text-brand"
              >
                <MapPin className="h-4 w-4" strokeWidth={1.5} />
              </a>
            </div>
          </div>
        </div>

        <div className="mt-12 border-t border-border pt-6 text-center text-xs text-muted-foreground">
          © 2026 Bloom Blossom. All rights reserved.
        </div>
      </div>
    </footer>
  )
}
