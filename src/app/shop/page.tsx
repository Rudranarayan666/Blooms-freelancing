import { Suspense } from 'react'
import type { Metadata } from 'next'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { ShopCatalog } from '@/features/catalog/components/shop-catalog'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { getProducts, getCategories } from '@/server/services/catalog-service'

export const metadata: Metadata = {
  title: 'Our Collection — Bloom Blossom',
  description:
    'Browse handmade bouquets, hampers, chocolate bouquets, and personalised gifts. Filter by category or search for something specific.',
}

export const dynamic = 'force-dynamic'

export default async function ShopPage() {
  const [products, categories] = await Promise.all([getProducts(), getCategories()])

  return (
    <>
      <SiteHeader />
      <main>
        <section className="bg-bg-alt py-12 md:py-16">
          <div className="mx-auto max-w-7xl px-4 text-center md:px-8">
            <span className="mx-auto mb-3 block h-0.5 w-12 rounded-full bg-gold" />
            <h1 className="font-serif text-4xl font-semibold tracking-tight text-foreground md:text-5xl text-balance">
              Our Collection
            </h1>
            <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground text-pretty">
              Every piece is handmade to order — pick a category or search for something
              specific.
            </p>
          </div>
        </section>
        <Suspense fallback={null}>
          <ShopCatalog products={products} categories={categories} />
        </Suspense>
      </main>
      <Footer />
      <FloatingWhatsApp />
    </>
  )
}
