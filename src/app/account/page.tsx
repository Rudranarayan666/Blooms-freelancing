import type { Metadata } from 'next'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { FloatingWhatsApp } from '@/components/shared/whatsapp-button'
import { AccountClient } from '@/features/account/components/account-client'
import { getCustomerSession } from '@/server/auth/customer-auth'
import { getCustomerProfile, getOrdersByCustomer } from '@/server/services/order-service'
import { getProducts, getSiteContent } from '@/server/services/catalog-service'

export const metadata: Metadata = {
  title: 'My Account & Orders — Bloom Blossom',
  description: 'View your Bloom Blossom orders, saved delivery addresses, and reorder past gifts.',
}

export const dynamic = 'force-dynamic'

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>
}) {
  const [{ order }, session, catalogProducts, content] = await Promise.all([
    searchParams,
    getCustomerSession(),
    getProducts(),
    getSiteContent(),
  ])

  const [orders, profile] = session
    ? await Promise.all([
        getOrdersByCustomer(session.uid, session.phone),
        getCustomerProfile(session.uid),
      ])
    : [[], { name: '', addresses: [] }]

  return (
    <>
      <SiteHeader />
      <main className="min-h-[70vh] bg-blush/50">
        <section className="bg-blush py-8 md:py-10">
          <div className="mx-auto max-w-[1280px] px-3 sm:px-6 lg:px-10">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-plum">
              CUSTOMER STUDIO ACCOUNT
            </span>
            <h1 className="mt-1 text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
              My Account &amp; Orders
            </h1>
          </div>
        </section>

        <div className="mx-auto max-w-[1280px] px-3 py-8 sm:px-6 md:py-12 lg:px-10">
          <AccountClient
            session={session}
            initialName={profile.name}
            orders={orders}
            initialAddresses={profile.addresses}
            catalogProducts={catalogProducts}
            highlightedOrderNumber={order}
            studioPhone={content.contactPhone}
          />
        </div>
      </main>
      <Footer />
      {content.showFloatingWhatsApp !== false && (
        <FloatingWhatsApp phone={content.contactPhone} />
      )}
    </>
  )
}
