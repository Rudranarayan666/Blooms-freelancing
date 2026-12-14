import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, Gift, MapPin, Sparkles } from 'lucide-react'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { SectionHeading } from '@/frontend/components/shared/section-heading'
import { MapEmbed } from '@/frontend/components/shared/map-embed'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { BannerSlider } from '@/frontend/features/catalog/components/banner-slider'
import { ProductShelf } from '@/frontend/features/catalog/components/product-shelf'
import { PersonalizedHomepageShelves } from '@/frontend/features/catalog/components/personalized-shelves'
import {
  CollectionsShowcase,
  type CollectionTile,
} from '@/frontend/features/catalog/components/collections-showcase'
import { Testimonials } from '@/frontend/features/catalog/components/testimonials'
import { getCategories, getProducts, getSiteContent } from '@/backend/catalog/catalog-service'
import { getSiteSettings } from '@/backend/catalog/pricing-service'
import type { Category, Product } from '@/shared/types/catalog'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { safeExternalHttpsUrl, site } from '@/shared/config/site'

export const dynamic = 'force-dynamic'

function pickCategoryImage(category: Category, products: Product[]): string {
  if (category.icon && (category.icon.startsWith('/') || category.icon.startsWith('http'))) {
    return category.icon
  }
  const match = products.find((p) => p.categories.includes(category.slug) && p.images[0])
  return match?.images[0] || ''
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
  const [allProducts, categories, content, settings] = await Promise.all([
    getProducts(),
    getCategories(),
    getSiteContent(),
    getSiteSettings(),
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

  const collectionTiles: CollectionTile[] = categories
    .filter((category) => category.showOnHomepage !== false)
    .map((category) => ({
      category,
      image: pickCategoryImage(category, allProducts),
    }))

  const activeBanners = (content.banners ?? []).filter(Boolean)

  return (
    <>
      <SiteHeader />
      <main id="main-content">
        {/* Editorial Hero OR Admin Promotional Banners */}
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
                {content.heroImage ? (
                  <Image
                    src={content.heroImage}
                    alt={content.heroHeadline || 'Inside Bloom Blossom Thane boutique'}
                    fill
                    priority
                    unoptimized={isUnoptimizedImageSrc(content.heroImage)}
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

        {/* 1. Immediate merchandising: The Popular Picks (#F6EBF1 blush band) */}
        {settings.showBestSellers !== false && (
          <section className="bg-blush pb-10 pt-6 md:pb-14 md:pt-9">
            <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
              <h2 className="text-[22px] font-normal tracking-tight text-foreground sm:text-[28px]">
                {content.featuredSectionTitle || 'The popular picks'}
              </h2>
              <div className="mt-4 md:mt-6">
                <ProductShelf
                  products={effectivePopular}
                  viewAllHref="/shop/best-seller"
                />
              </div>
            </div>
          </section>
        )}

        {/* 2. Image-led Collections (#FFFFFF band) */}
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

        {/* 2b. Guided Discovery Strip: Occasion/Budget + Gift Finder + Hamper Builder */}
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

        {/* 6b. Privacy-Conscious Personalisation (only shown when customer/guest history exists) */}
        <PersonalizedHomepageShelves products={allProducts} categories={categories} />

        {/* 7. Soft Pink Brand Story Panel ("Our Promise to You ♡") */}
        <section className="bg-blush pb-10 pt-2 md:pb-14">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <div className="rounded-xl bg-gradient-to-b from-[#f8dce8] to-[#fbeaf1] px-6 py-12 text-center text-plum sm:px-10 md:py-16">
              <h2 className="text-2xl font-bold tracking-tight text-plum sm:text-[26px]">
                {content.promiseTitle || 'Our Promise to You ♡'}
              </h2>
              <span
                aria-hidden="true"
                className="mx-auto mt-3 block h-[2px] w-[70px] bg-[#b63770]"
              />
              <p className="mx-auto mt-5 max-w-2xl text-sm leading-relaxed text-plum/90 sm:text-[15px]">
                {content.heroHeadline} {content.heroSubtext}
              </p>
              <p className="mx-auto mt-3 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-plum/90 sm:text-[15px]">
                {content.promiseBody ||
                  'Every bouquet and hamper is handcrafted at our Mumbra Kausa, Thane studio — with same-day fresh bouquet delivery across Mumbai & Thane, and safe pan-India dispatch for Hampers & Crochet Keepsakes.'}
              </p>
              <p className="mx-auto mt-4 text-sm font-bold text-plum sm:text-[15px]">
                {content.promiseFooter && !content.promiseFooter.toLowerCase().includes('crafted with petals')
                  ? content.promiseFooter
                  : 'Unique Gifts. Special Moments. ♡'}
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
            {settings.showTestimonials !== false && (
              <>
                <SectionHeading
                  title="Why Craft With Bloom Blossom"
                  subtitle="honest handmade quality, transparent substitutions and direct studio care"
                />
                <div className="mt-6">
                  <Testimonials
                    instagramUrl={content.instagramUrl}
                    pillars={content.trustPillars}
                  />
                </div>
              </>
            )}

            <div
              className={
                settings.showTestimonials !== false
                  ? 'mt-12 grid items-center gap-8 border-t border-border/70 pt-10 lg:grid-cols-2'
                  : 'grid items-center gap-8 lg:grid-cols-2'
              }
            >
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
                  href={safeExternalHttpsUrl(content.mapsUrl, site.mapsUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex min-h-[40px] items-center justify-center rounded-full bg-foreground px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-black/85"
                >
                  Get Directions
                </a>
              </div>
              <div>
                <MapEmbed
                  src={content.mapEmbedUrl}
                  directionsUrl={content.mapsUrl}
                  className="h-72 md:h-80"
                />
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
