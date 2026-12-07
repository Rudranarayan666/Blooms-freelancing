import { getOrders } from '@/backend/orders/order-service'
import { isDbEnabled, isShiprocketEnabled } from '@/backend/config/env'
import { requireAdminSession } from '@/backend/auth/admin-auth'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { OrdersAdminClient } from '@/frontend/features/admin/components/orders-admin-client'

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
        description="Search orders, approve dispatches, print packing slips, verify prepaid payments, push shipments to Shiprocket, and update courier tracking."
      />

      <OrdersAdminClient orders={orders} dbOn={dbOn} shiprocketOn={shiprocketOn} />
    </div>
  )
}
