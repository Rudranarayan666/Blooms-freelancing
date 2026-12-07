import { site } from '@/shared/config/site'
import { cn } from '@/frontend/lib/utils'

function safeGoogleMapsEmbedUrl(raw?: string): string {
  if (!raw) return site.mapEmbedUrl
  try {
    const parsed = new URL(raw)
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.google.com' ||
        parsed.hostname === 'maps.google.com' ||
        parsed.hostname === 'google.com')
    ) {
      return parsed.toString()
    }
  } catch {
    // fallback to default boutique map
  }
  return site.mapEmbedUrl
}

export function MapEmbed({
  className,
  src,
}: {
  className?: string
  src?: string
}) {
  const embedSrc = safeGoogleMapsEmbedUrl(src)

  return (
    <div
      className={cn(
        'overflow-hidden rounded-2xl border border-border shadow-soft',
        className,
      )}
    >
      <iframe
        title="Bloom Blossom boutique location on Google Maps"
        src={embedSrc}
        width="100%"
        height="100%"
        style={{ border: 0, minHeight: '100%' }}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
      />
    </div>
  )
}
