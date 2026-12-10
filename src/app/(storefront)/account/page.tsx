import type { Metadata } from 'next'
import { SiteHeader } from '@/frontend/components/layout/site-header'
import { Footer } from '@/frontend/components/layout/footer'
import { PageHero } from '@/frontend/components/shared/page-hero'
import { FloatingWhatsApp } from '@/frontend/components/shared/whatsapp-button'
import { AccountClient } from '@/frontend/features/account/components/account-client'
import { getCustomerSession } from '@/backend/auth/customer-auth'
import { getCustomerProfile } from '@/backend/customers/customer-service'
import { getOrdersByCustomer } from '@/backend/orders/order-service'
import { getProducts, getSiteContent } from '@/backend/catalog/catalog-service'

export const metadata: Metadata = {
  title: 'My Account & Orders — Bloom Blossom',
  description: 'View your Bloom Blossom orders, saved delivery addresses, and reorder past gifts.',
  robots: { index: false, follow: false },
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
        getCustomerProfile(session.uid, session.phone),
      ])
    : [[], { name: '', addresses: [] }]

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="min-h-[70vh] bg-blush/50">
        <PageHero
          eyebrow="CUSTOMER STUDIO ACCOUNT"
          title="My Account & Orders"
          crumbs={[{ label: 'Home', href: '/' }, { label: 'Account' }]}
        />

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
