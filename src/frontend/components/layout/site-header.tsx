import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { getCategories, getProducts, getSiteContent } from '@/backend/catalog/catalog-service'
import { Header, type SearchProductSummary } from '@/frontend/components/layout/header'
import { AnnouncementBar } from '@/frontend/components/layout/announcement-bar'

/** Server wrapper that places the Header above the Announcement Bar with lightweight search data. */
export async function SiteHeader() {
  const [categories, allProducts, content] = await Promise.all([
    getCategories(),
    getProducts(),
    getSiteContent(),
  ])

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
