import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { CategoryChips } from '@/features/catalog/components/category-chips'
import { ProductGrid } from '@/features/catalog/components/product-grid'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { getCategories, getCategoryBySlug, getProductsByCategory } from '@/server/services/catalog-service'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>
}): Promise<Metadata> {
  const { category } = await params
  const cat = await getCategoryBySlug(category)
  if (!cat) return { title: 'Category — Bloom Blossom' }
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
  const [cat, items, categories] = await Promise.all([
    getCategoryBySlug(category),
    getProductsByCategory(category),
    getCategories(),
  ])
  if (!cat) notFound()

  return (
    <>
      <SiteHeader />
      <main>
        <section className="bg-bg-alt py-12 md:py-16">
          <div className="mx-auto max-w-7xl px-4 text-center md:px-8">
            <span className="mx-auto mb-3 block h-0.5 w-12 rounded-full bg-gold" />
            <h1 className="font-serif text-4xl font-semibold tracking-tight text-foreground md:text-5xl text-balance">
              {cat.label}
            </h1>
            <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground text-pretty">
              {cat.blurb}
            </p>
          </div>
        </section>

        <div className="sticky top-16 z-30 border-b border-border bg-background/95 py-4 backdrop-blur-md md:top-20">
          <CategoryChips active={cat.slug} categories={categories} />
        </div>

        <div className="mx-auto max-w-7xl px-4 py-10 md:px-8 md:py-14">
          {items.length > 0 ? (
            <ProductGrid products={items} />
          ) : (
            <div className="mx-auto flex max-w-md flex-col items-center gap-5 py-16 text-center">
              <p className="text-lg leading-relaxed text-foreground/80 text-pretty">
                New designs for this category are on the way. Browse the full collection
                in the meantime.
              </p>
              <Link
                href="/shop"
                className="rounded-full bg-brand px-6 py-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-brand-dark"
              >
                View Full Collection
              </Link>
            </div>
          )}
        </div>
      </main>
      <Footer />
      <FloatingWhatsApp />
    </>
  )
}
