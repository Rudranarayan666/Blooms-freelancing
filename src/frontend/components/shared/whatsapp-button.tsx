'use client'

import { useEffect, useState } from 'react'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/shared/config/site'
import { useCart } from '@/frontend/features/cart/cart-context'
import { useWishlist } from '@/frontend/features/wishlist/wishlist-context'
import { cn } from '@/frontend/lib/utils'

/** Floating WhatsApp concierge CTA that yields to drawers and PDP mobile sticky bar. */
export function FloatingWhatsApp({ phone }: { phone?: string }) {
  const { isOpen: cartOpen } = useCart()
  const { isOpen: wishlistOpen } = useWishlist()
  const [stickyBarActive, setStickyBarActive] = useState(false)

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail
      setStickyBarActive(Boolean(detail))
    }
    window.addEventListener('bb-sticky-atc', handler)
    return () => window.removeEventListener('bb-sticky-atc', handler)
  }, [])

  if (cartOpen || wishlistOpen) return null

  return (
    <div
      className={cn(
        'fixed z-30 right-safe transition-all duration-200',
        stickyBarActive ? 'bottom-[4.5rem] md:bottom-safe' : 'bottom-safe',
      )}
    >
      <a
        href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE, phone)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with Bloom Blossom on WhatsApp"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-whatsapp text-white shadow-soft-lg transition-transform duration-200 hover:scale-105 active:scale-95"
      >
        <WhatsAppIcon className="h-6 w-6" />
      </a>
    </div>
  )
}
