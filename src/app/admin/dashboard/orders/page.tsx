import Link from 'next/link'
import { PackageOpen } from 'lucide-react'
import { getOrdersPaginated } from '@/backend/orders/order-service'
import { isDbEnabled } from '@/backend/config/env'
import { formatPrice } from '@/frontend/lib/format'
import { requireAdminSession } from '@/backend/auth/admin-auth'
import { ORDER_STATUSES, PAYMENT_STATUSES } from '@/shared/types/order'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { StatusSelect } from '@/frontend/features/admin/components/status-select'
import { ApproveDispatchButton } from '@/frontend/features/admin/components/order-ops-controls'

export const dynamic = 'force-dynamic'

export default async function OrdersAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string; paymentStatus?: string; q?: string }>
}) {
  await requireAdminSession()
  const sp = await searchParams
  const page = Math.max(1, Number(sp.page || 1) || 1)
  const status = sp.status || ''
  const paymentStatus = sp.paymentStatus || ''
  const search = sp.q || ''

  const data = await getOrdersPaginated({
    page,
    limit: 20,
    status: status || undefined,
    paymentStatus: paymentStatus || undefined,
    search: search || undefined,
  })
  const dbOn = isDbEnabled()

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders"
        description={`Track payments, personalisation notes, dispatch approval, and order status (${data.total} total).`}
      />

      <form className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3">
        <input
          name="q"
          defaultValue={search}
          placeholder="Search order #, phone, name, AWB..."
          className="h-9 flex-1 min-w-[200px] rounded-md border border-input bg-background px-3 text-sm"
        />
        <select
          name="status"
          defaultValue={status}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">All Order Statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          name="paymentStatus"
          defaultValue={paymentStatus}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">All Payment States</option>
          {PAYMENT_STATUSES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Filter
        </button>
      </form>

      {data.orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <PackageOpen className="h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-medium text-foreground">No matching orders</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {dbOn
              ? 'Customer prepaid orders will appear here in real time.'
              : 'Connect MongoDB (set MONGODB_URI) to receive and manage live orders.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Order &amp; Payment</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Items &amp; Notes</th>
                  <th className="px-4 py-3 font-medium">Amounts</th>
                  <th className="px-4 py-3 font-medium">Dispatch</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.orders.map((o) => (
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
                      <span className="mt-1 inline-block rounded bg-muted px-2 py-0.5 text-[11px] font-medium">
                        {o.paymentMethod} · {o.paymentStatus ?? 'pending'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{o.customer.name || '—'}</p>
                      <p className="text-xs text-muted-foreground">{o.customer.phone}</p>
                      {o.customer.address && (
                        <p className="mt-1 max-w-[220px] text-xs text-muted-foreground">
                          {o.customer.address}
                          {o.customer.city ? `, ${o.customer.city}` : ''}
                          {o.customer.pincode ? ` – ${o.customer.pincode}` : ''}
                        </p>
                      )}
                      {o.shippingZone && (
                        <span className="mt-1 inline-block text-[10px] uppercase tracking-wide text-muted-foreground">
                          Zone: {o.shippingZone}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      <ul className="space-y-1 text-xs">
                        {o.items.map((it, idx) => (
                          <li key={`${it.slug}-${idx}`}>
                            <span className="font-medium text-foreground">
                              {it.quantity} × {it.name}
                            </span>
                            {it.hamperDetails && (
                              <span className="block text-[11px] text-muted-foreground">
                                Base: {it.hamperDetails.baseName}
                                {it.hamperDetails.addons.length
                                  ? ` + ${it.hamperDetails.addons.map((a) => `${a.quantity}x ${a.name}`).join(', ')}`
                                  : ''}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                      {(o.personalisation?.giftNote || o.customer.notes) && (
                        <p className="mt-2 max-w-[260px] rounded bg-muted/60 px-2 py-1 text-[11px] text-foreground">
                          {o.personalisation?.giftNote || o.customer.notes}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold text-foreground">
                        {formatPrice(o.totalAmount ?? o.subtotal)}
                      </p>
                      <p className="text-muted-foreground">Sub: {formatPrice(o.subtotal)}</p>
                      {(o.discountAmount ?? 0) > 0 && (
                        <p className="text-emerald-700">
                          Disc ({o.couponCode}): -{formatPrice(o.discountAmount!)}
                        </p>
                      )}
                      <p className="text-muted-foreground">Ship: {formatPrice(o.shippingFee ?? 0)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <ApproveDispatchButton
                        orderNumber={o.orderNumber}
                        approved={o.dispatchApproved}
                        disabled={
                          o.status === 'cancelled' ||
                          o.status === 'refunded' ||
                          (o.paymentMethod === 'razorpay' && o.paymentStatus !== 'paid')
                        }
                      />
                      {o.awbCode && (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          AWB: {o.awbCode} ({o.shipmentStatus})
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusSelect orderNumber={o.orderNumber} status={o.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            Page {data.page} of {data.totalPages}
          </span>
          <div className="flex gap-2">
            {data.page > 1 && (
              <Link
                href={`/admin/dashboard/orders?page=${data.page - 1}`}
                className="rounded border border-border px-3 py-1.5 hover:bg-muted"
              >
                Previous
              </Link>
            )}
            {data.page < data.totalPages && (
              <Link
                href={`/admin/dashboard/orders?page=${data.page + 1}`}
                className="rounded border border-border px-3 py-1.5 hover:bg-muted"
              >
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
