'use client'

import Link from 'next/link'
import Image from 'next/image'
import { motion } from 'framer-motion'
import { ShoppingBag } from 'lucide-react'
import { WhatsAppIcon } from '@/components/whatsapp-icon'
import { useCart } from '@/components/cart/cart-context'
import { type Product, formatPrice } from '@/lib/products'
import { whatsappLink, productInquiryMessage } from '@/lib/site'

export function ProductCard({ product, index = 0 }: { product: Product; index?: number }) {
  const { addItem } = useCart()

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
          sizes="(max-width: 768px) 50vw, 25vw"
          className="object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        />
        {product.bestSeller && (
          <span className="absolute left-3 top-3 rounded-full bg-gold px-2.5 py-1 text-xs font-semibold text-white shadow-soft">
            Best Seller
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-4">
        <Link href={`/product/${product.slug}`}>
          <h3 className="font-serif text-base md:text-lg font-medium leading-tight text-foreground transition-colors group-hover:text-brand text-balance">
            {product.name}
          </h3>
        </Link>
        <p className="text-base md:text-lg font-semibold text-cta">{formatPrice(product.price)}</p>
        <div className="mt-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              addItem({
                slug: product.slug,
                name: product.name,
                price: product.price,
                image: product.images[0] || '/products/red-rose-bouquet.png',
              })
            }
            className="flex flex-1 items-center justify-center gap-2 rounded-full border border-brand bg-brand/5 px-3 py-2.5 text-sm font-medium text-brand transition-colors hover:bg-brand hover:text-primary-foreground"
          >
            <ShoppingBag className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            Add to Cart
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

