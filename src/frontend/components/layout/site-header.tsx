import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { getStaticCatalogSnapshot } from '@/frontend/lib/static-catalog'
import { Header, type SearchProductSummary } from '@/frontend/components/layout/header'
import { AnnouncementBar } from '@/frontend/components/layout/announcement-bar'

/** Builds Header and AnnouncementBar from build-time public snapshot (no server runtime needed). */
export async function SiteHeader() {
  const { categories, products: allProducts, siteContent: content } = await getStaticCatalogSnapshot()

  const searchProducts: SearchProductSummary[] = allProducts.map((p) => ({
    slug: p.slug,
    name: p.name,
    price: p.price,
    image: p.images[0] || DEFAULT_PRODUCT_IMAGE,
    categories: p.categories,
  }))

  return (
    <>
      <Header
        categories={categories}
        searchProducts={searchProducts}
        contactPhone={content.contactPhone}
      />
      {content.announcementEnabled && (
        <AnnouncementBar
          text={content.announcement}
          highlights={content.announcementHighlights}
        />
      )}
    </>
  )
}
