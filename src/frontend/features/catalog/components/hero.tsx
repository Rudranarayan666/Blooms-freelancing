'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { whatsappLink, DEFAULT_WHATSAPP_MESSAGE } from '@/shared/config/site'

export function Hero({
  headline = 'Flowers, Crafted by Hand. Gifts, Made with Love.',
  subtext = 'Handmade bouquets, hampers, and personalised gifts for birthdays, anniversaries, proposals, and every moment worth celebrating.',
  banners = [],
}: {
  headline?: string
  subtext?: string
  banners?: string[]
}) {
  const slides =
    banners.length > 0
      ? banners.map((b) => ({ src: b, alt: headline }))
      : [
          { src: '/products/red-rose-bouquet.png', alt: 'Handmade red rose bouquet' },
          { src: '/products/chocolate-bouquet.png', alt: 'Premium chocolate bouquet' },
          { src: '/products/pink-bouquet.png', alt: 'Blush pink flower bouquet' },
        ]
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused || slides.length <= 1) return
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % slides.length)
    }, 5000)
    return () => clearInterval(timer)
  }, [paused, slides.length])

  return (
    <section
      className="relative h-[78vh] min-h-[520px] w-full overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Slides — active slide 0 renders immediately for fast mobile LCP */}
      <div className="absolute inset-0">
        {slides.map((slide, i) => {
          const isActive = i === index
          if (i !== 0 && !isActive) return null
          return (
            <div
              key={`${slide.src}-${i}`}
              className={`absolute inset-0 transition-opacity duration-700 ease-out ${
                isActive ? 'opacity-100' : 'pointer-events-none opacity-0'
              }`}
            >
              <Image
                src={slide.src}
                alt={slide.alt}
                fill
                priority={i === 0}
                fetchPriority={i === 0 ? 'high' : undefined}
                sizes="100vw"
                className="object-cover"
              />
            </div>
          )
        })}
      </div>

      {/* Gradient overlay bottom-left */}
      <div className="absolute inset-0 bg-gradient-to-tr from-black/70 via-black/30 to-transparent" />

      {/* Content */}
      <div className="relative z-10 mx-auto flex h-full max-w-7xl flex-col justify-end px-4 pb-14 md:px-8 md:pb-20">
        <div className="max-w-2xl">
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
        </div>

        {/* Dots */}
        {slides.length > 1 && (
          <div className="mt-8 flex gap-2">
            {slides.map((s, i) => (
              <button
                key={`${s.src}-${i}`}
                aria-label={`Go to slide ${i + 1}`}
                onClick={() => setIndex(i)}
                className={`h-2 rounded-full transition-all ${
                  i === index ? 'w-8 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
