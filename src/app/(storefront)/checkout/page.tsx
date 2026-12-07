import { getCustomerSession } from '@/backend/auth/customer-auth'
import { getSavedAddresses } from '@/backend/orders/order-service'
import { CheckoutClient } from '@/frontend/features/checkout/components/checkout-client'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'

export const metadata = {
  title: 'Prepaid Checkout — Bloom Blossom',
}

export default async function CheckoutPage() {
  const session = await getCustomerSession()
  const savedAddresses = session ? await getSavedAddresses(session.uid) : []

  return (
    <>
      <SiteHeader />
      <main className="min-h-[70vh] bg-white">
        <section className="bg-blush py-7 md:py-9">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-plum">
              PREPAID ORDER RESERVATION
            </span>
            <h1 className="mt-1 text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
              Checkout
            </h1>
          </div>
        </section>
        <div className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10">
          <CheckoutClient session={session} savedAddresses={savedAddresses} />
        </div>
      </main>
      <Footer />
    </>
  )
}
