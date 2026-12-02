"use client"

import { useState } from "react"
import { Minus, Plus, ShoppingBag } from "lucide-react"
import { useCart } from "../cart-context"

type AddToCartProps = {
  slug: string
  name: string
  price: number
  image: string
}

export function AddToCart({ slug, name, price, image }: AddToCartProps) {
  const { addItem } = useCart()
  const [qty, setQty] = useState(1)

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="flex items-center justify-center rounded-full border border-border">
        <button
          type="button"
          onClick={() => setQty((q) => Math.max(1, q - 1))}
          aria-label="Decrease quantity"
          className="flex h-12 w-12 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted"
        >
          <Minus className="h-4 w-4" strokeWidth={2} />
        </button>
        <span className="w-10 text-center text-base font-semibold tabular-nums">{qty}</span>
        <button
          type="button"
          onClick={() => setQty((q) => q + 1)}
          aria-label="Increase quantity"
          className="flex h-12 w-12 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
      <button
        type="button"
        onClick={() => addItem({ slug, name, price, image }, qty)}
        className="flex flex-1 items-center justify-center gap-2 rounded-full bg-brand px-6 py-4 text-base font-medium text-primary-foreground shadow-soft transition-colors hover:bg-brand-dark"
      >
        <ShoppingBag className="h-5 w-5" strokeWidth={1.5} />
        Add to Cart
      </button>
    </div>
  )
}
