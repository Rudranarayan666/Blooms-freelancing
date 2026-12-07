import { site } from '@/shared/config/site'
import { cn } from '@/frontend/lib/utils'

export function MapEmbed({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'overflow-hidden rounded-2xl border border-border shadow-soft',
        className,
      )}
    >
      <iframe
        title="Bloom Blossom boutique location on Google Maps"
        src={site.mapEmbedUrl}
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
