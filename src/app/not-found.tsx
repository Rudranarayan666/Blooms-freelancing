import Link from 'next/link'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main-content" className="bg-blush/50 py-20">
        <div className="mx-auto max-w-lg px-4 text-center">
          <span className="text-xs font-bold uppercase tracking-[0.14em] text-plum">
            404 · PAGE NOT FOUND
          </span>
          <h1 className="mt-2 text-3xl font-normal tracking-tight text-foreground sm:text-4xl">
            We couldn&apos;t find that page
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
            The bouquet or page you are looking for may have moved or sold out. Explore our live
            collections or let our Gift Finder match something special.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/shop"
              className="rounded-full bg-foreground px-7 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black/85"
            >
              Browse All Products
            </Link>
            <Link
              href="/gift-finder"
              className="rounded-full border border-foreground bg-white px-7 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-blush-soft"
            >
              Try Gift Finder
            </Link>
          </div>
        </div>
      </main>
      <Footer />
      <FloatingWhatsApp />
    </>
  )
}
