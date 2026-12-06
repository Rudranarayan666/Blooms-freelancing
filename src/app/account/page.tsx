import type { Metadata } from 'next'
import { SiteHeader } from '@/components/layout/site-header'
import { Footer } from '@/components/layout/footer'
import { PageHero } from '@/components/shared/page-hero'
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
