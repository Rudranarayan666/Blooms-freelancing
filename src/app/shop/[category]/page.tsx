import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { CategoryChips } from '@/features/catalog/components/category-chips'
import { ProductGrid } from '@/features/catalog/components/product-grid'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import {
  getCategories,
  getCategoryBySlug,
  getProductsByCategory,
  getSiteContent,
} from '@/server/services/catalog-service'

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
    title: `${cat.name} — Bloom Blossom`,
    description: cat.blurb,
  }
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ category: string }>
}) {
  const { category } = await params
  const [cat, items, categories, content] = await Promise.all([
    getCategoryBySlug(category),
    getProductsByCategory(category),
    getCategories(),
    getSiteContent(),
  ])
  if (!cat) notFound()

  return (
    <>
      <SiteHeader />
      <main className="bg-blush/50">
        <section className="bg-blush py-8 md:py-11">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <h1 className="text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
              {cat.name}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground sm:text-[15px]">
              {cat.blurb}
            </p>
          </div>
        </section>

        <div className="border-b border-border bg-white py-3.5">
          <CategoryChips active={cat.slug} categories={categories} />
        </div>

        <div className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10">
          {items.length > 0 ? (
            <ProductGrid products={items} />
          ) : (
            <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
              <p className="text-base leading-relaxed text-foreground/80 text-pretty">
                New designs for this collection are on the way. Browse all products in the
                meantime.
              </p>
              <Link
                href="/shop"
                className="rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black/85"
              >
                View All Products
              </Link>
            </div>
          )}
        </div>
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
