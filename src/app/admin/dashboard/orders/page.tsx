import { getOrders } from '@/server/services/order-service'
import { isDbEnabled, isShiprocketEnabled } from '@/config/env'
import { requireAdminSession } from '@/server/auth/admin-auth'
import { PageHeader } from '@/features/admin/components/page-header'
import { OrdersAdminClient } from '@/features/admin/components/orders-admin-client'

export const dynamic = 'force-dynamic'

export default async function OrdersAdminPage() {
  await requireAdminSession()
  const orders = await getOrders()
  const dbOn = isDbEnabled()
  const shiprocketOn = isShiprocketEnabled()

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Search orders, verify prepaid payments, push shipments to Shiprocket when dispatching, and update courier tracking."
      />

      <OrdersAdminClient orders={orders} dbOn={dbOn} shiprocketOn={shiprocketOn} />
    </div>
  )
}
