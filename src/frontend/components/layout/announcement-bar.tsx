const DEFAULT_HIGHLIGHTS = [
  'HANDCRAFTED FRESH TO ORDER IN THANE',
  'PREPAID VIA RAZORPAY & OPTIONAL ADVANCE',
  'PERSONALISED GIFT NOTES INCLUDED FREE',
]

export function AnnouncementBar({
  text,
  highlights,
}: {
  text: string
  highlights?: string[]
}) {
  const extra = (highlights && highlights.length > 0 ? highlights : DEFAULT_HIGHLIGHTS).filter(Boolean)
  const items = [...(text ? [text] : []), ...extra]

  const strip = (
    <div className="flex shrink-0 items-center gap-8 px-4">
      {items.map((item, idx) => (
        <span key={idx} className="inline-flex items-center gap-8 whitespace-nowrap">
          <span>{item}</span>
          <span aria-hidden="true" className="text-[10px] opacity-85">
            ✦
          </span>
        </span>
      ))}
    </div>
  )

  return (
    <div
      role="region"
      aria-label="Announcement bar"
      className="relative w-full overflow-hidden bg-foreground py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-white sm:text-xs"
    >
      <div className="animate-marquee">
        {strip}
        {strip}
      </div>
    </div>
  )
}
