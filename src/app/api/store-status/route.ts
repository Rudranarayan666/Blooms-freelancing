import { NextResponse } from 'next/server'
import { getLiveSiteSettings } from '@/backend/catalog/pricing-service'

export const dynamic = 'force-dynamic'

export async function GET() {
  const settings = await getLiveSiteSettings()
  return NextResponse.json(
    {
      ok: true,
      storeMode: settings.storeMode,
      maintenanceMessage: settings.maintenanceMessage,
      storeModeReason: settings.storeModeReason,
      customHamperEnabled: settings.customHamperEnabled,
      couponsEnabled: settings.couponsEnabled,
      partialPaymentEnabled: Boolean(settings.partialPaymentEnabled),
      checkedAt: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store, private, max-age=0',
      },
    },
  )
}
