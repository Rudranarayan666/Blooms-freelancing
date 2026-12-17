import type { ReactNode } from 'react'
import { StorefrontGate } from '@/frontend/components/layout/storefront-gate'
import { getStaticCatalogSnapshot } from '@/frontend/lib/static-catalog'

export default async function StorefrontLayout({ children }: { children: ReactNode }) {
  const { settings, siteContent } = await getStaticCatalogSnapshot()

  return (
    <StorefrontGate
      initialStoreMode={settings.storeMode}
      initialMaintenanceMessage={settings.maintenanceMessage}
      initialPhone={siteContent.contactPhone}
      initialEmail={siteContent.contactEmail}
    >
      {children}
    </StorefrontGate>
  )
}
