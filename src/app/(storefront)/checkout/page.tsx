import { CheckoutHydrator } from '@/frontend/features/checkout/components/checkout-hydrator'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { PageHero } from '@/frontend/components/shared/page-hero'
import { getStaticCatalogSnapshot } from '@/frontend/lib/static-catalog'

export const metadata = {
  title: 'Prepaid Checkout — Bloom Blossom',
  robots: { index: false, follow: false },
}

export default async function CheckoutPage() {
  const { products, siteContent: content, settings } = await getStaticCatalogSnapshot()

  const liveCatalog: Record<string, { price: number; inStock: boolean; stockQuantity: number }> = {}
  for (const p of products) {
    liveCatalog[p.slug] = {
      price: p.price,
      inStock: p.inStock !== false,
      stockQuantity: p.stockQuantity ?? 0,
    }
  }

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="min-h-[70vh] bg-white">
        <PageHero
          eyebrow="PREPAID CHECKOUT ONLY"
          title="Checkout"
          crumbs={[{ label: 'Home', href: '/' }, { label: 'Shop', href: '/shop' }, { label: 'Checkout' }]}
        />
        <div className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10">
          <CheckoutHydrator
            initialDeliveryFee={content.deliveryFee ?? settings.localShippingFee ?? 0}
            initialFreeDeliveryAbove={
              content.freeDeliveryAbove ?? settings.freeShippingThresholdLocal ?? 999
            }
            initialCouponsEnabled={settings.couponsEnabled !== false}
            initialRazorpayEnabled={settings.razorpayEnabled}
            initialStoreMode={settings.storeMode}
            initialStoreModeReason={settings.storeModeReason}
            initialPartialPaymentEnabled={Boolean(settings.partialPaymentEnabled)}
            initialLiveCatalog={liveCatalog}
          />
        </div>
      </main>
      <Footer />
    </>
  )
}
