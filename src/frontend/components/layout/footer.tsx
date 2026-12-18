import Link from 'next/link'
import Image from 'next/image'
import { MapPin, Phone, Mail } from 'lucide-react'
import { InstagramIcon, YoutubeIcon } from '@/frontend/components/shared/social-icons'
import { NewsletterSubscribe } from '@/frontend/components/layout/newsletter-subscribe'
import { CookiePreferencesButton } from '@/frontend/components/layout/cookie-preferences-button'
import { safeExternalHttpsUrl, site } from '@/shared/config/site'
import { policies } from '@/shared/config/policies'
import { getStaticCatalogSnapshot } from '@/frontend/lib/static-catalog'

export async function Footer() {
  const { siteContent: content } = await getStaticCatalogSnapshot()

  return (
    <footer className="border-t border-border bg-white text-foreground">
      {/* Bold Petals-inspired centered updates block */}
      <div className="mx-auto max-w-[1280px] px-4 pt-12 pb-10 md:px-10">
        <div className="mb-8 flex justify-center">
          <Image
            src="/logo/bloom-blossom-wordmark.png"
            alt="Bloom Blossom — Unique Gifts. Special Moments."
            width={220}
            height={66}
            sizes="(max-width: 639px) 180px, 220px"
            className="h-auto w-[180px] object-contain sm:w-[220px]"
          />
        </div>
        <NewsletterSubscribe phone={content.contactPhone} />

        {/* Storefront details row — compact, scannable, mobile friendly */}
        <div className="mt-10 grid grid-cols-1 gap-8 border-t border-border/70 pt-8 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-foreground">
              Collections
            </h3>
            <ul className="mt-3 space-y-2 text-muted-foreground">
              <li>
                <Link href="/shop/best-seller" className="hover:text-foreground">
                  Popular Picks
                </Link>
              </li>
              <li>
                <Link href="/build-hamper" className="hover:text-foreground">
                  Gift Hampers
                </Link>
              </li>
              <li>
                <Link href="/shop/real" className="hover:text-foreground">
                  Fresh Flowers
                </Link>
              </li>
              <li>
                <Link href="/shop/artificial" className="hover:text-foreground">
                  Keepsake Flowers
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-foreground">
              Company
            </h3>
            <ul className="mt-3 space-y-2 text-muted-foreground">
              <li>
                <Link href="/about" className="hover:text-foreground">
                  About Bloom Blossom
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-foreground">
                  Contact Us
                </Link>
              </li>
              <li>
                <Link href="/shop" className="hover:text-foreground">
                  All Products
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-foreground">
              Thane Boutique
            </h3>
            <ul className="mt-3 space-y-2.5 text-muted-foreground">
              <li className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-plum" strokeWidth={1.5} />
                <span className="leading-relaxed">{content.contactAddress}</span>
              </li>
              <li className="flex items-center gap-2">
                <Phone className="h-4 w-4 shrink-0 text-plum" strokeWidth={1.5} />
                <a href={`tel:+91${content.contactPhone.replace(/\D/g, '').slice(-10)}`} className="hover:text-foreground">
                  +91 {content.contactPhone.replace(/\D/g, '').slice(-10)}
                </a>
              </li>
              <li className="flex items-start gap-2">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-plum" strokeWidth={1.5} />
                <a
                  href={`mailto:${content.contactEmail}`}
                  className="[overflow-wrap:anywhere] hover:text-foreground"
                >
                  {content.contactEmail}
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-foreground">
              Follow Our Studio
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Fresh bouquet unboxings, festive hampers, and custom requests.
            </p>
            <div className="mt-4 flex items-center gap-2.5">
              <a
                href={safeExternalHttpsUrl(content.instagramUrl, site.socials.instagram)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-foreground/80 transition-colors hover:border-foreground hover:text-foreground"
              >
                <InstagramIcon className="h-4 w-4" />
              </a>
              <a
                href={safeExternalHttpsUrl(content.youtubeUrl, site.socials.youtube)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="YouTube"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-foreground/80 transition-colors hover:border-foreground hover:text-foreground"
              >
                <YoutubeIcon className="h-4 w-4" />
              </a>
              <a
                href={safeExternalHttpsUrl(content.mapsUrl, site.socials.maps)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Google Maps"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-foreground/80 transition-colors hover:border-foreground hover:text-foreground"
              >
                <MapPin className="h-4 w-4" strokeWidth={1.5} />
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom copyright + inline dot-separated policies bar */}
      <div className="border-t border-border/80 py-6">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-center gap-x-2 gap-y-1.5 px-4 text-xs text-muted-foreground md:px-10">
          <span>© 2026, Bloom Blossom</span>
          {policies.map((p) => (
            <span key={p.slug} className="inline-flex items-center gap-2">
              <span aria-hidden="true">·</span>
              <Link href={`/policies/${p.slug}`} className="hover:text-foreground hover:underline">
                {p.title}
              </Link>
            </span>
          ))}
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true">·</span>
            <CookiePreferencesButton />
          </span>
        </div>
      </div>
    </footer>
  )
}
