import { site } from '@/config/site'
import { cn } from '@/lib/utils'

export function MapEmbed({
  className,
  src,
}: {
  className?: string
  src?: string
}) {
  const embedSrc = src && src.startsWith('https://') ? src : site.mapEmbedUrl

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
