'use client'

import { Heart } from 'lucide-react'
import { useWishlist } from '../wishlist-context'
import { cn } from '@/frontend/lib/utils'

export function ProductWishlistButton({
  slug,
  name,
  price,
  originalPrice,
  image,
}: {
  slug: string
  name: string
  price: number
  originalPrice?: number
  image: string
}) {
  const { has, toggle } = useWishlist()
  const active = has(slug)

  return (
    <button
      type="button"
      onClick={() => toggle({ slug, name, price, originalPrice, image })}
      className={cn(
        'flex h-11 w-full items-center justify-center gap-2 text-sm font-medium transition-colors',
        active
          ? 'bg-[#c4004d] text-white'
          : 'bg-sale text-white hover:bg-cta-hover',
      )}
    >
      <Heart className={cn('h-4 w-4', active && 'fill-white')} strokeWidth={1.75} />
      {active ? 'Saved in Wishlist' : 'Add to Wishlist'}
    </button>
  )
}
