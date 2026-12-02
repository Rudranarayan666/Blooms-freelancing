'use client'

import Link from 'next/link'
import Image from 'next/image'
import { motion } from 'framer-motion'
import { ShoppingBag } from 'lucide-react'
import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { useCart } from '@/features/cart/cart-context'
import type { Product } from '@/types/catalog'
import { formatPrice } from '@/lib/format'
import { whatsappLink, productInquiryMessage } from '@/config/site'

import { cn } from '@/lib/utils'

export function ProductCard({ product, index = 0 }: { product: Product; index?: number }) {
  const { addItem } = useCart()

  const hasDiscount = product.originalPrice && product.originalPrice > product.price
  const discountPercent = hasDiscount
    ? Math.round(((product.originalPrice! - product.price) / product.originalPrice!) * 100)
    : 0
  const isOutOfStock = product.inStock === false

  return (
    <motion.article
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.5, ease: 'easeOut', delay: (index % 4) * 0.08 }}
      className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-shadow hover:shadow-soft-lg"
    >
      <Link
        href={`/product/${product.slug}`}
        className="relative block aspect-square overflow-hidden bg-muted"
      >
        <Image
          src={product.images[0] || '/products/red-rose-bouquet.png'}
          alt={product.name}
          fill
          loading="lazy"
          sizes="(max-width: 639px) 100vw, (max-width: 767px) 50vw, (max-width: 1023px) 33vw, 25vw"
          className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        />
        {product.bestSeller && !isOutOfStock && (
          <span className="absolute left-3 top-3 rounded-full bg-gold px-2.5 py-1 text-xs font-semibold text-white shadow-soft">
            Best Seller
          </span>
        )}
        {isOutOfStock && (
          <span className="absolute left-3 top-3 rounded-full bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-white shadow-soft">
            Out of Stock
          </span>
        )}
        {hasDiscount && !isOutOfStock && (
          <span className="absolute right-3 top-3 rounded-full bg-red-500 px-2.5 py-1 text-xs font-bold text-white shadow-soft">
            {discountPercent}% OFF
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <Link href={`/product/${product.slug}`}>
          <h3 className="font-serif text-base md:text-lg font-medium leading-tight text-foreground transition-colors group-hover:text-brand text-balance">
            {product.name}
          </h3>
        </Link>
        <div className="flex items-center gap-2">
          <p className="text-base md:text-lg font-semibold text-cta">{formatPrice(product.price)}</p>
          {hasDiscount && (
            <p className="text-sm text-muted-foreground line-through">{formatPrice(product.originalPrice!)}</p>
          )}
        </div>
        <div className="mt-auto flex items-center gap-2">
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={() =>
              addItem({
                slug: product.slug,
                name: product.name,
                price: product.price,
                image: product.images[0] || '/products/red-rose-bouquet.png',
              })
            }
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-full border px-3 py-2.5 text-sm font-medium transition-colors",
              isOutOfStock 
                ? "border-muted bg-muted text-muted-foreground cursor-not-allowed" 
                : "border-brand bg-brand/5 text-brand hover:bg-brand hover:text-primary-foreground"
            )}
          >
            <ShoppingBag className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            {isOutOfStock ? 'Out of Stock' : 'Add to Cart'}
          </button>
          <a
            href={whatsappLink(productInquiryMessage(product.name))}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Inquire on WhatsApp"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-whatsapp text-white shadow-sm transition-transform hover:scale-105"
          >
            <WhatsAppIcon className="h-5 w-5" />
          </a>
        </div>
      </div>
    </motion.article>
  )
}

