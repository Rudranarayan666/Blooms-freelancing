'use client'

import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, Gift, Sparkles } from 'lucide-react'
import { SectionHeading } from '@/frontend/components/shared/section-heading'
import { BannerSlider } from '@/frontend/features/catalog/components/banner-slider'
import { ProductShelf } from '@/frontend/features/catalog/components/product-shelf'
import { PersonalizedHomepageShelves } from '@/frontend/features/catalog/components/personalized-shelves'
import {
  CollectionsShowcase,
  type CollectionTile,
} from '@/frontend/features/catalog/components/collections-showcase'
import { useLiveCatalogData } from '@/frontend/lib/live-catalog-client'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import type { Category, Product } from '@/shared/types/catalog'
import type { SiteContent } from '@/shared/types/site'
import type { PublicStaticSettings } from '@/frontend/lib/static-catalog'

function isImageUrl(value?: string): value is string {
  return Boolean(value && (value.startsWith('/') || value.startsWith('http')))
}

function buildCollectionTiles(categories: Category[], products: Product[]): CollectionTile[] {
  const visible = categories.filter((category) => category.showOnHomepage !== false)
  const usedImages = new Set<string>()
  const resolved = new Map<string, string>()

  // Pass 1: preserve explicit admin-configured category cover images first,
  // skipping duplicate URLs already claimed by an earlier category tile.
  for (const category of visible) {
    if (isImageUrl(category.icon) && !usedImages.has(category.icon)) {
      resolved.set(category.slug, category.icon)
      usedImages.add(category.icon)
    }
  }

  // Pass 2: pick distinct matching product photos so sibling collection cards don't repeat.
  for (const category of visible) {
    if (resolved.has(category.slug)) continue
    const matchingProducts = products.filter(
      (p) => p.categories.includes(category.slug) && p.images.some(isImageUrl),
    )
    let picked = ''
    for (const product of matchingProducts) {
      const candidate = product.images.find((img) => isImageUrl(img) && !usedImages.has(img))
      if (candidate) {
        picked = candidate
        break
      }
    }
    if (!picked) {
      picked = matchingProducts[0]?.images.find(isImageUrl) || ''
    }
    if (picked) usedImages.add(picked)
    resolved.set(category.slug, picked)
  }

  return visible.map((category) => ({
    category,
    image: resolved.get(category.slug) || '',
  }))
}

const QUICK_DISCOVERY_LINKS = [
  { label: 'Birthday', href: '/shop?occasion=birthday' },
  { label: 'Anniversary', href: '/shop?occasion=anniversary' },
  { label: 'Wedding & Nikah', href: '/shop?occasion=wedding' },
  { label: 'Under ₹899', href: '/shop?budget=under-899' },
  { label: '₹900 – ₹1,499', href: '/shop?budget=900-1499' },
  { label: '₹1,500+', href: '/shop?budget=1500-plus' },
]

export function LiveStorefrontHome({
  initialProducts,
  initialCategories,
  content,
  settings,
}: {
  initialProducts: Product[]
  initialCategories: Category[]
  content: SiteContent
  settings: PublicStaticSettings
}) {
  const { products: allProducts, categories } = useLiveCatalogData({
    products: initialProducts,
    categories: initialCategories,
  })

  const popularPicks = allProducts.filter((p) => p.bestSeller && p.inStock !== false)
  const effectivePopular =
    popularPicks.length >= 4
      ? popularPicks
      : allProducts.filter((p) => p.inStock !== false).slice(0, 8)

  const hamperSpecials = allProducts
    .filter((p) =>
      p.categories.some((c) => ['hamper', 'girls', 'for-mans'].includes(c)),
    )
    .slice(0, 6)

  const chocolateSpecials = allProducts.filter((p) =>
    p.categories.some((c) => ['chocolate'].includes(c)),
  )

  const floralKeepsakes = allProducts.filter((p) =>
    p.categories.some((c) => ['real', 'single-rose', 'artificial'].includes(c)),
  )

  const weddingSpecials = allProducts.filter((p) =>
    p.categories.some((c) => ['wedding-nikah'].includes(c)),
  )

  const collectionTiles: CollectionTile[] = buildCollectionTiles(categories, allProducts)

  const activeBanners = (content.banners ?? []).filter(Boolean)
  const heroImage = content.heroImage || effectivePopular[0]?.images?.[0] || ''

  return (
    <>
      {activeBanners.length > 0 ? (
        <>
          <BannerSlider
            banners={activeBanners}
            altPrefix={content.heroHeadline || 'Bloom Blossom showcase'}
          />
          {content.heroHeadline && (
            <section className="bg-white py-5 text-center md:py-6">
              <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
                <h1 className="text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
                  {content.heroHeadline}
                </h1>
                {content.heroSubtext && (
                  <p className="mx-auto mt-1.5 max-w-2xl text-sm text-muted-foreground">
                    {content.heroSubtext}
                  </p>
                )}
              </div>
            </section>
          )}
        </>
      ) : (
        <section className="border-b border-border/70 bg-white py-6 md:py-10">
          <div className="mx-auto grid max-w-[1280px] items-center gap-6 px-3 sm:px-6 md:grid-cols-12 md:gap-10 lg:px-10">
            <div className="md:col-span-7">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-plum">
                MUMBRA KAUSA, THANE STUDIO · PREPAID GIFTS
              </span>
              <h1 className="mt-2 text-2xl font-normal leading-tight tracking-tight text-foreground sm:text-4xl text-balance">
                {content.heroHeadline}
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-[15px] text-pretty">
                {content.heroSubtext}
              </p>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <Link
                  href="/shop"
                  className="inline-flex h-10 items-center justify-center rounded-full bg-foreground px-6 text-sm font-medium text-white transition-colors hover:bg-black/85"
                >
                  Shop All Gifts
                </Link>
                <Link
                  href="/gift-finder"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-foreground bg-white px-5 text-sm font-medium text-foreground transition-colors hover:bg-blush-soft"
                >
                  <Sparkles className="h-3.5 w-3.5 text-plum" />
                  Gift Finder
                </Link>
                <Link
                  href="/build-hamper"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border bg-blush-soft px-5 text-sm font-medium text-plum transition-colors hover:border-foreground"
                >
                  <Gift className="h-3.5 w-3.5" />
                  Build a Combo
                </Link>
              </div>
            </div>
            <div className="relative aspect-[16/10] overflow-hidden border border-border bg-blush-soft md:col-span-5 md:aspect-[4/3]">
              {heroImage ? (
                <Image
                  src={heroImage}
                  alt={content.heroHeadline || 'Inside Bloom Blossom Thane boutique'}
                  fill
                  priority
                  unoptimized={isUnoptimizedImageSrc(heroImage)}
                  sizes="(max-width: 767px) 100vw, 40vw"
                  className="object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center text-plum/70">
                  <Gift className="h-9 w-9" strokeWidth={1.3} />
                  <span className="text-xs font-semibold uppercase tracking-[0.12em]">
                    Bloom Blossom Studio
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {settings.showBestSellers !== false && (
        <section className="bg-blush pb-10 pt-6 md:pb-14 md:pt-9">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <h2 className="text-[22px] font-normal tracking-tight text-foreground sm:text-[28px]">
              {content.featuredSectionTitle || 'The popular picks'}
            </h2>
            <div className="mt-4 md:mt-6">
              <ProductShelf products={effectivePopular} viewAllHref="/shop/best-seller" />
            </div>
          </div>
        </section>
      )}

      {content.showCollections !== false && (
        <section className="bg-white py-10 md:py-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <SectionHeading title="Collections" viewAllHref="/shop" />
            <div className="mt-5 md:mt-7">
              <CollectionsShowcase tiles={collectionTiles} />
            </div>
          </div>
        </section>
      )}

      {content.showGiftDiscovery !== false && (
        <section className="border-y border-border/70 bg-blush-soft py-8 md:py-10">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <div className="grid gap-5 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6">
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-plum">
                  SHOP BY OCCASION &amp; BUDGET
                </span>
                <div className="no-scrollbar mt-3 flex flex-wrap gap-2">
                  {QUICK_DISCOVERY_LINKS.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="rounded-full border border-border bg-white px-4 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground hover:bg-foreground hover:text-white sm:text-sm"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:col-span-6">
                <Link
                  href="/gift-finder"
                  className="group flex items-center justify-between border border-border bg-white p-4 transition-colors hover:border-foreground"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blush text-plum">
                      <Sparkles className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-foreground">Gift Finder</p>
                      <p className="text-xs text-muted-foreground">Match in 3 quick steps</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-foreground/60 transition-transform group-hover:translate-x-0.5" />
                </Link>

                <Link
                  href="/build-hamper"
                  className="group flex items-center justify-between border border-border bg-white p-4 transition-colors hover:border-foreground"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blush text-plum">
                      <Gift className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-foreground">Build a Gift Combo</p>
                      <p className="text-xs text-muted-foreground">Pair items &amp; live card note</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-foreground/60 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {hamperSpecials.length > 0 && (
        <section className="bg-blush py-10 md:py-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <SectionHeading
              title="Hampers & custom gifting"
              subtitle="curated gift boxes and combo hampers wrapped to delight"
            />
            <div className="mt-5 md:mt-6">
              <ProductShelf products={hamperSpecials} viewAllHref="/shop/hamper" />
            </div>
          </div>
        </section>
      )}

      {chocolateSpecials.length > 0 && (
        <section className="border-t border-white/60 bg-blush py-10 md:py-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <SectionHeading
              title="Chocolate & celebration specials"
              subtitle="make birthdays and surprises unforgettable with handmade bouquets"
            />
            <div className="mt-5 md:mt-6">
              <ProductShelf products={chocolateSpecials} viewAllHref="/shop/chocolate" />
            </div>
          </div>
        </section>
      )}

      {floralKeepsakes.length > 0 && (
        <section className="bg-white py-10 md:py-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <SectionHeading
              title="Floral & keepsake blooms"
              subtitle="fresh blooms crafted to order and satin flowers that never wilt"
            />
            <div className="mt-5 md:mt-6">
              <ProductShelf products={floralKeepsakes} viewAllHref="/shop/real" />
            </div>
          </div>
        </section>
      )}

      {weddingSpecials.length > 0 && (
        <section className="bg-blush py-10 md:py-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <SectionHeading
              title="Wedding & nikah specials"
              subtitle="elegant white florals, bridal bags and keepsake arrangements"
            />
            <div className="mt-5 md:mt-6">
              <ProductShelf products={weddingSpecials} viewAllHref="/shop/wedding-nikah" />
            </div>
          </div>
        </section>
      )}

      <PersonalizedHomepageShelves products={allProducts} categories={categories} />
    </>
  )
}
