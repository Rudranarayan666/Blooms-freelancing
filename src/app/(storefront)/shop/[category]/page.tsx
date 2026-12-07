import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { PageHero } from '@/frontend/components/shared/page-hero'
import { ShopCatalog } from '@/frontend/features/catalog/components/shop-catalog'
import { RecentlyViewedSection } from '@/frontend/features/catalog/components/recently-viewed'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import {
  getCategories,
  getCategoryBySlug,
  getProducts,
  getSiteContent,
} from '@/backend/catalog/catalog-service'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>
}): Promise<Metadata> {
  const { category } = await params
  const cat = await getCategoryBySlug(category)
  if (!cat) return { title: 'Collection — Bloom Blossom' }
  return {
    title: cat.seoTitle || `${cat.name} — Bloom Blossom`,
    description: cat.seoDescription || cat.blurb,
  }
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>
}) {
  const { category } = await params
  const [cat, products, categories, content] = await Promise.all([
    getCategoryBySlug(category),
    getProducts(),
    getCategories(),
    getSiteContent(),
  ])
  if (!cat) notFound()

  return (
    <>
      <SiteHeader />
      <main id="main-content">
        <PageHero
          eyebrow="COLLECTION"
          title={cat.name}
          description={cat.blurb}
          crumbs={[
            { label: 'Home', href: '/' },
            { label: 'All Products', href: '/shop' },
            { label: cat.name },
          ]}
        />

        <Suspense fallback={null}>
          <ShopCatalog
            key={cat.slug}
            products={products}
            categories={categories}
            studioPhone={content.contactPhone}
            initialCategory={cat.slug}
          />
        </Suspense>

        <RecentlyViewedSection />
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
