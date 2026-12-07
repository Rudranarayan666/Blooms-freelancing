import { Truck } from 'lucide-react'
import { requireAdminSession } from '@/backend/auth/admin-auth'
import { getOrdersPaginated } from '@/backend/orders/order-service'
import { getAllShipments } from '@/backend/shipping/shipment-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { ShipmentOpsControls } from '@/frontend/features/admin/components/shipment-ops-controls'

export const dynamic = 'force-dynamic'

export default async function ShipmentsAdminPage() {
  await requireAdminSession()
  const [{ orders }, shipments] = await Promise.all([
    getOrdersPaginated({ page: 1, limit: 100 }),
    getAllShipments(100),
  ])

  const shipmentByOrder = new Map(shipments.map((s) => [s.orderNumber, s]))
  const dispatchCandidates = orders.filter(
    (o) =>
      o.status !== 'cancelled' &&
      o.status !== 'refunded' &&
      (o.paymentStatus === 'paid' || o.paymentMethod === 'prepaid-whatsapp'),
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shipments & Dispatch Control"
        description="Approve orders manually before creating Shiprocket shipments, assigning AWBs, or syncing tracking."
      />

      {dispatchCandidates.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <Truck className="h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">No orders ready for dispatch</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Paid prepaid orders will appear here for manual approval and Shiprocket AWB dispatch.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Destination</th>
                  <th className="px-4 py-3 font-medium">AWB &amp; Courier</th>
                  <th className="px-4 py-3 font-medium">Shipment State</th>
                  <th className="px-4 py-3 font-medium">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {dispatchCandidates.map((o) => {
                  const ship = shipmentByOrder.get(o.orderNumber)
                  const awbCode = ship?.awbCode || o.awbCode
                  const courierName = ship?.courierName || o.courierName
                  const status = ship?.status || o.shipmentStatus || 'not-created'
                  return (
                    <tr key={o.orderNumber} className="align-top hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">#{o.orderNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          {o.customer.name} · {o.shippingZone ?? 'pan-india'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <p>{o.customer.city}</p>
                        <p>{o.customer.pincode}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {awbCode ? (
                          <div>
                            <p className="font-mono font-medium text-foreground">{awbCode}</p>
                            <p className="text-muted-foreground">{courierName || 'Assigned'}</p>
                            {ship?.labelUrl && (
                              <a
                                href={ship.labelUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-primary hover:underline"
                              >
                                Download Label
                              </a>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">No AWB yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="rounded bg-muted px-2 py-0.5 font-medium">{status}</span>
                        {ship?.lastError && (
                          <p className="mt-1 max-w-[200px] text-[11px] text-destructive">
                            {ship.lastError}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <ShipmentOpsControls
                          orderNumber={o.orderNumber}
                          dispatchApproved={Boolean(o.dispatchApproved)}
                          awbCode={awbCode}
                          shipmentStatus={status}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
