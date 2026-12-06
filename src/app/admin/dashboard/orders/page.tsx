import { getOrders } from '@/server/services/order-service'
import { isDbEnabled } from '@/config/env'
import { requireAdminSession } from '@/server/auth/admin-auth'
import { PageHeader } from '@/features/admin/components/page-header'
import { OrdersAdminClient } from '@/features/admin/components/orders-admin-client'

export const dynamic = 'force-dynamic'

export default async function OrdersAdminPage() {
  await requireAdminSession()
  const orders = await getOrders()
  const dbOn = isDbEnabled()

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Search orders, verify prepaid payments, message customers on WhatsApp, and update courier tracking."
      />

      <OrdersAdminClient orders={orders} dbOn={dbOn} />
    </div>
  )
}
