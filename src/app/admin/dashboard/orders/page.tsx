import { PackageOpen } from 'lucide-react'
import { getOrders } from '@/server/services/order-service'
import { isDbEnabled } from '@/config/env'
import { formatPrice } from '@/lib/format'
import { requireAdminSession } from '@/server/auth/admin-auth'
import { PageHeader } from '@/features/admin/components/page-header'
import { StatusSelect } from '@/features/admin/components/status-select'
import { OrderFulfillmentPopover } from '@/features/admin/components/order-fulfillment-popover'
import { Badge } from '@/components/ui/badge'

export const dynamic = 'force-dynamic'

export default async function OrdersAdminPage() {
  await requireAdminSession()
  const orders = await getOrders()
  const dbOn = isDbEnabled()

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Track prepaid confirmation, customer gift notes, and fulfillment status."
      />

      {orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <PackageOpen className="h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium text-foreground">No orders yet</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {dbOn
              ? 'Orders placed at checkout will appear here in real time.'
              : 'Connect MongoDB (set MONGODB_URI) to receive and manage live orders.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Customer &amp; Notes</th>
                  <th className="px-4 py-3 font-medium">Items</th>
                  <th className="px-4 py-3 font-medium">Payment</th>
                  <th className="px-4 py-3 font-medium">Status &amp; Courier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {orders.map((o) => (
                  <tr key={o.orderNumber} className="align-top transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">#{o.orderNumber}</p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(o.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{o.customer.name || '—'}</p>
                      <p className="text-xs text-muted-foreground">{o.customer.phone}</p>
                      {o.customer.address && (
                        <p className="mt-1 max-w-[240px] text-xs text-muted-foreground">
                          {o.customer.address}
                          {o.customer.city ? `, ${o.customer.city}` : ''}
                          {o.customer.pincode ? ` – ${o.customer.pincode}` : ''}
                        </p>
                      )}
                      {o.customer.notes && (
                        <p className="mt-1.5 max-w-[240px] rounded bg-muted/60 px-2 py-1 text-[11px] text-foreground">
                          <span className="font-semibold">Note:</span> {o.customer.notes}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      <ul className="space-y-0.5">
                        {o.items.map((it, idx) => (
                          <li key={`${it.slug}-${idx}`}>
                            {it.quantity} × {it.name}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">
                        {formatPrice(o.totalAmount ?? o.subtotal)}
                      </p>
                      {Boolean(o.shippingFee && o.shippingFee > 0) && (
                        <p className="text-[11px] text-muted-foreground">
                          incl. {formatPrice(o.shippingFee!)} delivery
                        </p>
                      )}
                      <Badge
                        variant={o.paymentStatus === 'paid' ? 'secondary' : 'outline'}
                        className="mt-1 text-[10px] uppercase"
                      >
                        {o.paymentStatus ?? 'pending'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <StatusSelect orderNumber={o.orderNumber} status={o.status} />
                      <div className="flex flex-col items-start">
                        <OrderFulfillmentPopover order={o} />
                        {o.awbCode && (
                          <span className="mt-1 text-[11px] text-muted-foreground">
                            {o.courierName ? `${o.courierName}: ` : ''}
                            {o.awbCode}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
