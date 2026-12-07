'use client'

import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/shared/config/site'
import { useCart } from '@/frontend/features/cart/cart-context'
import { useWishlist } from '@/frontend/features/wishlist/wishlist-context'

/** Floating WhatsApp concierge CTA hidden while drawers are open to avoid overlap. */
export function FloatingWhatsApp() {
  const { isOpen: cartOpen } = useCart()
  const { isOpen: wishlistOpen } = useWishlist()

  if (cartOpen || wishlistOpen) return null

  return (
    <div className="fixed z-30 right-safe bottom-safe">
      <a
        href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with Bloom Blossom on WhatsApp"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-whatsapp text-white shadow-soft-lg transition-transform duration-200 hover:scale-105 active:scale-95 md:h-13 md:w-13"
      >
        <WhatsAppIcon className="h-6 w-6" />
      </a>
    </div>
  )
}
