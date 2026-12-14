import { getCustomerSession } from '@/backend/auth/customer-auth'
import { getCustomerProfile } from '@/backend/customers/customer-service'
import { getProducts, getSiteContent } from '@/backend/catalog/catalog-service'
import { getSiteSettings } from '@/backend/catalog/pricing-service'
import { isRazorpayEnabled } from '@/backend/config/env'
import { CheckoutClient } from '@/frontend/features/checkout/components/checkout-client'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { PageHero } from '@/frontend/components/shared/page-hero'

export const metadata = {
  title: 'Prepaid Checkout — Bloom Blossom',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

export default async function CheckoutPage() {
  const [session, content, settings, products] = await Promise.all([
    getCustomerSession(),
    getSiteContent(),
    getSiteSettings(),
    getProducts(),
  ])
  const profile = session
    ? await getCustomerProfile(session.uid, session.phone)
    : { name: '', addresses: [] }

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
          <CheckoutClient
            session={session}
            savedName={profile.name}
            savedAddresses={profile.addresses}
            deliveryFee={content.deliveryFee ?? settings.localShippingFee ?? 0}
            freeDeliveryAbove={content.freeDeliveryAbove ?? settings.freeShippingThresholdLocal ?? 999}
            couponsEnabled={settings.couponsEnabled !== false}
            razorpayEnabled={isRazorpayEnabled()}
            storeMode={settings.storeMode}
            storeModeReason={settings.storeModeReason}
            partialPaymentEnabled={Boolean(settings.partialPaymentEnabled)}
            liveCatalog={liveCatalog}
          />
        </div>
      </main>
      <Footer />
    </>
  )
}
