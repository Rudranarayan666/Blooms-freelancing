'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { useCart } from '@/frontend/features/cart/cart-context'

const CartDrawer = dynamic(
  () => import('@/frontend/features/cart/components/cart-drawer').then((m) => m.CartDrawer),
  { ssr: false },
)

/** Delays loading Sheet/CartDrawer JS until the cart is opened, then keeps it mounted for smooth close transitions. */
export function CartDrawerHost() {
  const { isOpen } = useCart()
  const [everOpened, setEverOpened] = useState(false)

  if (isOpen && !everOpened) {
    setEverOpened(true)
  }

  if (!everOpened) return null
  return <CartDrawer />
}
