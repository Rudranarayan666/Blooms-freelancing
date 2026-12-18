import { HeartHandshake, ShieldCheck, Truck } from 'lucide-react'
import { InstagramIcon } from '@/frontend/components/shared/social-icons'
import { safeExternalHttpsUrl, site } from '@/shared/config/site'
import type { StudioHighlight } from '@/shared/types/site'

const DEFAULT_PROMISES: StudioHighlight[] = [
  {
    title: 'Crafted fresh to order',
    body: 'Nothing sits pre-packed on a shelf. Each bouquet and hamper is arranged after your order is confirmed.',
  },
  {
    title: 'Transparent flower substitutions',
    body: 'If a seasonal flower or ribbon shade runs low, we substitute with equal or higher value—or confirm with you first.',
  },
  {
    title: 'Mumbai fresh & pan-India gifts',
    body: 'Fresh bouquets dispatch within Mumbai & Thane in 24–48 hours. Hampers and crochet keepsakes ship across India.',
  },
]

const ICONS = [HeartHandshake, ShieldCheck, Truck]

export function Testimonials({
  instagramUrl,
  pillars,
}: {
  instagramUrl?: string
  pillars?: StudioHighlight[]
}) {
  const igHref = safeExternalHttpsUrl(instagramUrl, site.socials.instagram)
  const igHandle = (() => {
    try {
      const seg = new URL(igHref).pathname.replace(/^\/+|\/+$/g, '').split('/')[0]
      return seg ? `@${seg}` : '@bloomblossom12'
    } catch {
      return '@bloomblossom12'
    }
  })()
  const items = pillars && pillars.length > 0 ? pillars : DEFAULT_PROMISES

  return (
    <div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {items.map(({ title, body }, idx) => {
          const Icon = ICONS[idx % ICONS.length]
          return (
            <div
              key={`${title}-${idx}`}
              className="flex flex-col border border-border bg-white p-5 transition-colors hover:border-foreground/30"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blush-soft text-plum">
                <Icon className="h-4 w-4" strokeWidth={1.75} />
              </span>
              <h3 className="mt-3.5 text-base font-bold text-foreground">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
            </div>
          )
        })}
      </div>

      <div className="mt-7 flex flex-col items-center gap-2 text-center">
        <a
          href={igHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-full border border-foreground px-6 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-foreground hover:text-white"
        >
          <InstagramIcon className="h-4 w-4" />
          See Real Bouquets &amp; Reels on {igHandle}
        </a>
        <p className="text-xs text-muted-foreground">
          Browse real unboxings, ribbon pairings, and custom customer gifts on Instagram.
        </p>
      </div>
    </div>
  )
}
