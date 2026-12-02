'use client'

import dynamic from 'next/dynamic'

const WishlistDrawer = dynamic(
  () => import('./wishlist-drawer').then((m) => m.WishlistDrawer),
  { ssr: false },
)

export function WishlistDrawerHost() {
  return <WishlistDrawer />
}
