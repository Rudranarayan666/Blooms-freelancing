import { getCustomerSession } from '@/server/auth/customer-auth'
import { getCustomerProfile } from '@/server/services/order-service'
import { getProducts, getSiteContent } from '@/server/services/catalog-service'
import { isRazorpayEnabled } from '@/config/env'
import { CheckoutClient } from '@/features/checkout/components/checkout-client'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { PageHero } from '@/components/shared/page-hero'

export const metadata = {
  title: 'Prepaid Checkout — Bloom Blossom',
}

export const dynamic = 'force-dynamic'

export default async function CheckoutPage() {
  const [session, content, products] = await Promise.all([
    getCustomerSession(),
    getSiteContent(),
    getProducts(),
  ])
  const profile = session
    ? await getCustomerProfile(session.uid)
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
            deliveryFee={content.deliveryFee ?? 0}
            freeDeliveryAbove={content.freeDeliveryAbove ?? 999}
            razorpayEnabled={isRazorpayEnabled()}
            liveCatalog={liveCatalog}
          />
        </div>
      </main>
      <Footer />
    </>
  )
}
