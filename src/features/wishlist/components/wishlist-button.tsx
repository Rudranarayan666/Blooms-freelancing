'use client'

import { Heart } from 'lucide-react'
import { useWishlist } from '../wishlist-context'

export function WishlistButton() {
  const { count, open } = useWishlist()

  return (
    <button
      type="button"
      onClick={open}
      aria-label={`Open wishlist (${count} items)`}
      className="relative flex h-9 w-9 items-center justify-center rounded-full text-foreground transition-colors duration-150 hover:bg-blush-soft active:scale-95 sm:h-10 sm:w-10"
    >
      <Heart
        className={`h-5 w-5 transition-colors duration-150 ${count > 0 ? 'fill-sale text-sale' : 'text-foreground'}`}
        strokeWidth={1.5}
      />
      {count > 0 && (
        <span
          key={count}
          className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-sale px-1 text-[10px] font-bold leading-none text-white animate-in zoom-in-75 duration-200"
        >
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  )
}
