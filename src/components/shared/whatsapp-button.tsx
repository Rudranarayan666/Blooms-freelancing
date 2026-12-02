'use client'

import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/config/site'

/** Floating WhatsApp button shown on public pages (safe-area aware). */
export function FloatingWhatsApp() {
  return (
    <div className="fixed z-40 right-safe bottom-safe">
      <a
        href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with Bloom Blossom on WhatsApp"
        className="flex h-14 w-14 items-center justify-center rounded-full bg-whatsapp text-white shadow-soft-lg transition-transform duration-200 hover:scale-105 active:scale-95"
      >
        <WhatsAppIcon className="h-7 w-7" />
      </a>
    </div>
  )
}
