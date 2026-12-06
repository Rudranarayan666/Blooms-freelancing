import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, Gift, MapPin, Sparkles } from 'lucide-react'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { SectionHeading } from '@/components/shared/section-heading'
import { MapEmbed } from '@/components/shared/map-embed'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { ProductShelf } from '@/features/catalog/components/product-shelf'
import {
  CollectionsShowcase,
  type CollectionTile,
} from '@/features/catalog/components/collections-showcase'
import { Testimonials } from '@/features/catalog/components/testimonials'
import { getCategories, getProducts, getSiteContent } from '@/server/services/catalog-service'
import type { Category, Product } from '@/types/catalog'
import { site } from '@/config/site'

export const dynamic = 'force-dynamic'

function pickCategoryImage(category: Category, products: Product[]): string {
  if (category.icon && (category.icon.startsWith('/') || category.icon.startsWith('http'))) {
    return category.icon
  }
  const match = products.find((p) => p.categories.includes(category.slug) && p.images[0])
  return match?.images[0] || '/products/pink-bouquet.png'
}

const QUICK_DISCOVERY_LINKS = [
  { label: 'Birthday', href: '/shop?occasion=birthday' },
  { label: 'Anniversary', href: '/shop?occasion=anniversary' },
  { label: 'Wedding & Nikah', href: '/shop?occasion=wedding' },
  { label: 'Under ₹899', href: '/shop?budget=under-899' },
  { label: '₹900 – ₹1,499', href: '/shop?budget=900-1499' },
  { label: '₹1,500+', href: '/shop?budget=1500-plus' },
]

export default async function HomePage() {
  const [allProducts, categories, content] = await Promise.all([
    getProducts(),
    getCategories(),
    getSiteContent(),
  ])

  const popularPicks = allProducts.filter((p) => p.bestSeller && p.inStock !== false)
  const effectivePopular =
    popularPicks.length >= 4
      ? popularPicks
      : allProducts.filter((p) => p.inStock !== false).slice(0, 8)

  const hamperSpecials = allProducts
    .filter((p) =>
      p.categories.some((c) => ['hamper', 'girls', 'for-mans', 'cake'].includes(c)),
    )
    .slice(0, 6)

  const chocolateSpecials = allProducts.filter((p) =>
    p.categories.some((c) => ['chocolate', 'trending'].includes(c)),
  )

  const floralKeepsakes = allProducts.filter((p) =>
    p.categories.some((c) => ['real', 'single-rose', 'crochet', 'artificial'].includes(c)),
  )

  const weddingSpecials = allProducts.filter((p) =>
    p.categories.some((c) => ['wedding-nikah', 'money-bouquet'].includes(c)),
  )

  const collectionTiles: CollectionTile[] = categories.map((category) => ({
    category,
    image: pickCategoryImage(category, allProducts),
  }))

  const activeBanners = (content.banners ?? []).filter(Boolean)

  return (
    <>
      <SiteHeader />
      <main>
        {/* Optional admin promotional banners */}
        {activeBanners.length > 0 && (
          <section className="bg-white pt-4">
            <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
              <div className="relative aspect-[16/6] w-full overflow-hidden border border-border bg-blush-soft sm:aspect-[21/6]">
                <Image
                  src={activeBanners[0]}
                  alt={content.heroHeadline || 'Bloom Blossom showcase'}
                  fill
                  priority
                  sizes="100vw"
                  className="object-cover"
                />
              </div>
            </div>
          </section>
        )}

        {/* 1. Immediate merchandising: The Popular Picks (#F6EBF1 blush band) */}
        <section className="bg-blush pb-10 pt-6 md:pb-14 md:pt-9">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <h1 className="text-[22px] font-normal tracking-tight text-foreground sm:text-[28px]">
              The popular picks
            </h1>
            <div className="mt-4 md:mt-6">
              <ProductShelf
                products={effectivePopular}
                viewAllHref="/shop/best-seller"
              />
            </div>
          </div>
        </section>

        {/* 2. Image-led Collections (#FFFFFF band) */}
        <section className="bg-white py-10 md:py-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <SectionHeading title="Collections" viewAllHref="/shop" />
            <div className="mt-5 md:mt-7">
              <CollectionsShowcase tiles={collectionTiles} />
            </div>
          </div>
        </section>

        {/* 2b. Guided Discovery Strip: Occasion/Budget + Gift Finder + Hamper Builder */}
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

        {/* 3. Hampers & Custom Gifting showcase (#F6EBF1 band — consistent action cards) */}
        {hamperSpecials.length > 0 && (
          <section className="bg-blush py-10 md:py-14">
            <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
              <SectionHeading
                title="Hampers & custom gifting"
                subtitle="curated gift boxes and combo hampers wrapped to delight"
              />
              <div className="mt-5 md:mt-6">
                <ProductShelf
                  products={hamperSpecials}
                  viewAllHref="/shop/hamper"
                />
              </div>
            </div>
          </section>
        )}

        {/* 4. Chocolate & Trending Bouquets (#F6EBF1 band) */}
        {chocolateSpecials.length > 0 && (
          <section className="border-t border-white/60 bg-blush py-10 md:py-14">
            <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
              <SectionHeading
                title="Chocolate & celebration specials"
                subtitle="make birthdays and surprises unforgettable with handmade bouquets"
              />
              <div className="mt-5 md:mt-6">
                <ProductShelf
                  products={chocolateSpecials}
                  viewAllHref="/shop/chocolate"
                />
              </div>
            </div>
          </section>
        )}

        {/* 5. Everlasting & Fresh Blooms (#FFFFFF band) */}
        {floralKeepsakes.length > 0 && (
          <section className="bg-white py-10 md:py-14">
            <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
              <SectionHeading
                title="Floral & crochet keepsakes"
                subtitle="fresh blooms crafted today and crochet flowers that never wilt"
              />
              <div className="mt-5 md:mt-6">
                <ProductShelf
                  products={floralKeepsakes}
                  viewAllHref="/shop/real"
                />
              </div>
            </div>
          </section>
        )}

        {/* 6. Wedding, Nikah & Milestone Bouquets (#F6EBF1 band) */}
        {weddingSpecials.length > 0 && (
          <section className="bg-blush py-10 md:py-14">
            <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
              <SectionHeading
                title="Wedding & nikah specials"
                subtitle="elegant white florals, money bouquets and keepsake arrangements"
              />
              <div className="mt-5 md:mt-6">
                <ProductShelf
                  products={weddingSpecials}
                  viewAllHref="/shop/wedding-nikah"
                />
              </div>
            </div>
          </section>
        )}

        {/* 7. Soft Pink Brand Story Panel ("Our Promise to You ♡") */}
        <section className="bg-blush pb-10 pt-2 md:pb-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <div className="rounded-xl bg-gradient-to-b from-[#f8dce8] to-[#fbeaf1] px-6 py-12 text-center text-plum sm:px-10 md:py-16">
              <h2 className="text-2xl font-bold tracking-tight text-plum sm:text-[26px]">
                Our Promise to You ♡
              </h2>
              <span
                aria-hidden="true"
                className="mx-auto mt-3 block h-[2px] w-[70px] bg-[#b63770]"
              />
              <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-plum/90 sm:text-[15px]">
                {content.heroHeadline} {content.heroSubtext}
              </p>
              <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-plum/90 sm:text-[15px]">
                Every bouquet and hamper is handcrafted at our Mumbra Kausa, Thane studio — with
                same-day fresh bouquet delivery across Mumbai &amp; Thane, and safe pan-India
                dispatch for Hampers &amp; Crochet Keepsakes.
              </p>
              <p className="mx-auto mt-4 text-sm font-bold text-plum sm:text-[15px]">
                Crafted with petals, delivered with love. ♡
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/shop"
                  className="inline-flex min-h-[42px] items-center justify-center rounded-full bg-white px-7 py-2.5 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-blush-soft"
                >
                  Explore Store
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 8. Boutique Standards, Instagram Community & Thane Studio (#FFFFFF band) */}
        <section className="border-t border-border/60 bg-white py-10 md:py-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <SectionHeading
              title="Why Craft With Bloom Blossom"
              subtitle="honest handmade quality, transparent substitutions and direct studio care"
            />
            <div className="mt-6">
              <Testimonials />
            </div>

            <div className="mt-12 grid items-center gap-8 border-t border-border/70 pt-10 lg:grid-cols-2">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                  Visit Our Thane Boutique
                </h2>
                <p className="mt-2.5 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                  Every bouquet is freshly arranged at our boutique before heading out. Drop in
                  or message us on WhatsApp for custom colours and urgent same-day orders.
                </p>
                <p className="mt-4 flex items-start gap-2 text-sm text-foreground/90">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-plum" strokeWidth={1.6} />
                  {content.contactAddress || site.address}
                </p>
                <a
                  href={site.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex min-h-[40px] items-center justify-center rounded-full bg-foreground px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-black/85"
                >
                  Get Directions
                </a>
              </div>
              <div>
                <MapEmbed className="h-64 md:h-72" />
                <p className="mt-2.5 text-center text-xs text-muted-foreground">
                  Fresh flower bouquets deliver within Mumbai &amp; nearby areas. Hampers ship across India.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
