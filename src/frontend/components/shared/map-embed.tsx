import { ExternalLink, MapPin } from 'lucide-react'
import { safeExternalHttpsUrl, safeGoogleMapsEmbedUrl, site } from '@/shared/config/site'
import { cn } from '@/frontend/lib/utils'

export { safeGoogleMapsEmbedUrl }

export function MapEmbed({
  className,
  src,
  directionsUrl,
}: {
  className?: string
  src?: string
  directionsUrl?: string
}) {
  const embedSrc = safeGoogleMapsEmbedUrl(src)
  const openUrl = safeExternalHttpsUrl(directionsUrl, site.mapsUrl)

  return (
    <div
      className={cn(
        'relative min-h-[280px] w-full overflow-hidden rounded-2xl border border-border bg-blush-soft shadow-soft',
        className,
      )}
    >
      <iframe
        title="Bloom Blossom boutique location pin on Google Maps"
        src={embedSrc}
        width="100%"
        height="100%"
        className="block h-full min-h-[280px] w-full border-0"
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
      />
      <a
        href={openUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-white/95 px-3 py-1.5 text-xs font-semibold text-foreground shadow-sm backdrop-blur-xs transition-colors hover:bg-blush-soft"
      >
        <MapPin className="h-3.5 w-3.5 text-sale" aria-hidden="true" />
        <span>Mumbra Kausa, Thane 400612</span>
        <ExternalLink className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
      </a>
    </div>
  )
}
