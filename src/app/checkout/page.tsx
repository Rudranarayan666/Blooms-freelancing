import { getCustomerSession } from '@/server/auth/customer-auth'
import { getCustomerProfile } from '@/server/services/order-service'
import { getSiteContent } from '@/server/services/catalog-service'
import { isRazorpayEnabled } from '@/config/env'
import { CheckoutClient } from '@/features/checkout/components/checkout-client'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'

export const metadata = {
  title: 'Prepaid Checkout — Bloom Blossom',
}

export const dynamic = 'force-dynamic'

export default async function CheckoutPage() {
  const [session, content] = await Promise.all([
    getCustomerSession(),
    getSiteContent(),
  ])
  const profile = session
    ? await getCustomerProfile(session.uid)
    : { name: '', addresses: [] }

  return (
    <>
      <SiteHeader />
      <main className="min-h-[70vh] bg-white">
        <section className="bg-blush py-7 md:py-9">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-plum">
              PREPAID CHECKOUT ONLY
            </span>
            <h1 className="mt-1 text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
              Checkout
            </h1>
          </div>
        </section>
        <div className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10">
          <CheckoutClient
            session={session}
            savedName={profile.name}
            savedAddresses={profile.addresses}
            deliveryFee={content.deliveryFee ?? 0}
            freeDeliveryAbove={content.freeDeliveryAbove ?? 999}
            razorpayEnabled={isRazorpayEnabled()}
          />
        </div>
      </main>
      <Footer />
    </>
  )
}
