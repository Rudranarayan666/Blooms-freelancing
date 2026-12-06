export function AnnouncementBar({ text }: { text: string }) {
  const highlights = [
    ...(text ? [text] : []),
    'HANDCRAFTED FRESH TO ORDER IN THANE',
    'PREPAID ORDERS VIA UPI & WHATSAPP',
    'PERSONALISED GIFT NOTES INCLUDED FREE',
  ]

  const strip = (
    <div className="flex shrink-0 items-center gap-8 px-4">
      {highlights.map((item, idx) => (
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
