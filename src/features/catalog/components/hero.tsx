'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { AnimatePresence, motion } from 'framer-motion'
import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/config/site'
import { SkyParticles } from '@/features/catalog/components/sky-particles'

export function Hero({
  headline = 'Flowers, Crafted by Hand. Gifts, Made with Love.',
  subtext = 'Handmade bouquets, hampers, and personalised gifts for birthdays, anniversaries, proposals, and every moment worth celebrating.',
  banners = [],
}: {
  headline?: string
  subtext?: string
  banners?: string[]
}) {
  const slides = banners.length > 0 
    ? banners.map(b => ({ src: b, alt: headline }))
    : [
        { src: '/products/red-rose-bouquet.png', alt: 'Handmade red rose bouquet' },
        { src: '/products/chocolate-bouquet.png', alt: 'Premium chocolate bouquet' },
        { src: '/products/pink-bouquet.png', alt: 'Blush pink flower bouquet' },
      ]
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (paused) return
    timer.current = setInterval(() => {
      setIndex((i) => (i + 1) % slides.length)
    }, 5000)
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
  }, [paused])

  return (
    <section
      className="relative h-[78vh] min-h-[520px] w-full overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Slides */}
      <AnimatePresence initial={false}>
        <motion.div
          key={index}
          initial={{ opacity: 0, scale: 1.02 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="absolute inset-0"
        >
          <Image
            src={slides[index].src}
            alt={slides[index].alt}
            fill
            priority={index === 0}
            fetchPriority={index === 0 ? 'high' : undefined}
            sizes="100vw"
            className="object-cover"
          />
        </motion.div>
      </AnimatePresence>

      {/* Gradient overlay bottom-left */}
      <div className="absolute inset-0 bg-gradient-to-tr from-black/70 via-black/30 to-transparent" />

      {/* Magical Sky Particles */}
      <SkyParticles />

      {/* Content */}
      <div className="relative z-10 mx-auto flex h-full max-w-7xl flex-col justify-end px-4 pb-14 md:px-8 md:pb-20">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.2, ease: [0.21, 0.47, 0.32, 0.98] }}
          className="max-w-2xl"
        >
          <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-xs font-medium uppercase tracking-wide text-white backdrop-blur-sm">
            Thane&apos;s #1 Handmade Bouquet Boutique
          </span>
          <h1 className="mt-4 font-serif text-4xl font-semibold leading-[1.1] tracking-tight text-white text-balance md:text-6xl">
            {headline}
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-white/85 md:text-lg text-pretty">
            {subtext}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a
              href={whatsappLink(DEFAULT_WHATSAPP_MESSAGE)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-full bg-cta px-6 py-3 text-sm font-medium text-white shadow-soft transition-colors hover:bg-cta-hover"
            >
              <WhatsAppIcon className="h-4 w-4" />
              Order on WhatsApp
            </a>
            <Link
              href="/shop"
              className="rounded-full border border-white/40 bg-white/10 px-6 py-3 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/20"
            >
              Browse Collection
            </Link>
          </div>
        </motion.div>

        {/* Dots */}
        <div className="mt-8 flex gap-2">
          {slides.map((s, i) => (
            <button
              key={s.src}
              aria-label={`Go to slide ${i + 1}`}
              onClick={() => setIndex(i)}
              className={`h-2 rounded-full transition-all ${
                i === index ? 'w-8 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
