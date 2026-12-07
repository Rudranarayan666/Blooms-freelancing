import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { whatsappLink } from '@/shared/config/site'

export function NewsletterSubscribe({ phone }: { phone?: string }) {
  const optInLink = whatsappLink(
    'Hi Bloom Blossom! Please share festive hamper updates and seasonal bouquet launches with me.',
    phone,
  )

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center text-center">
      <h2 className="text-lg font-medium text-foreground sm:text-xl">
        Get festive drops &amp; custom hamper ideas
      </h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Message our Thane studio on WhatsApp for seasonal flower updates or custom color themes.
      </p>
      <a
        href={optInLink}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-full border border-foreground bg-white px-6 py-2 text-sm font-medium text-foreground transition-colors hover:bg-foreground hover:text-white"
      >
        <WhatsAppIcon className="h-4 w-4 text-whatsapp" />
        Get updates on WhatsApp
      </a>
    </div>
  )
}
