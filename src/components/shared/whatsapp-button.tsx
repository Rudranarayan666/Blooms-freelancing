'use client'

import { motion } from 'framer-motion'
import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/config/site'

/** Floating WhatsApp button shown on every public page (safe-area aware). */
export function FloatingWhatsApp() {
  return (
    <div
      className="fixed z-40 right-safe bottom-safe"
    >
      <motion.a
        href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with Bloom Blossom on WhatsApp"
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-whatsapp text-white shadow-soft-lg"
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.95 }}
        animate={{ scale: [1, 1.05, 1] }}
        transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-whatsapp/40" />
        <WhatsAppIcon className="h-7 w-7" />
      </motion.a>
    </div>
  )
}
