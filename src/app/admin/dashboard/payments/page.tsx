import { CreditCard } from 'lucide-react'
import { requireAdminSession } from '@/backend/auth/admin-auth'
import { getAdminPaymentsList } from '@/backend/admin/admin-operations-service'
import { formatPrice } from '@/frontend/lib/format'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { ReconcilePaymentsButton } from '@/frontend/features/admin/components/order-ops-controls'
import { RefundPaymentButton } from '@/frontend/features/admin/components/payment-ops-controls'

export const dynamic = 'force-dynamic'

export default async function PaymentsAdminPage() {
  await requireAdminSession()
  const payments = await getAdminPaymentsList(100)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Reconciliation"
        description="Razorpay transaction ledger, payment statuses, reconciliation, and refunds."
        action={<ReconcilePaymentsButton />}
      />

      {payments.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <CreditCard className="h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">No Razorpay payment records yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Razorpay orders, captures, failures, and refunds will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Razorpay IDs</th>
                  <th className="px-4 py-3 font-medium">Method</th>
                  <th className="px-4 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {payments.map((p) => {
                  const maxRefundable = Math.max(0, p.amount - p.refundedAmount)
                  const refundable =
                    ['captured', 'partially-refunded'].includes(p.status) && maxRefundable > 0
                  return (
                    <tr key={p.razorpayOrderId} className="align-top hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">#{p.orderNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(p.createdAt).toLocaleString('en-IN')}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        <p>{p.razorpayOrderId}</p>
                        {p.razorpayPaymentId && <p className="text-foreground">{p.razorpayPaymentId}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs uppercase text-muted-foreground">
                        {p.method || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-semibold text-foreground">{formatPrice(p.amount)}</p>
                        {p.refundedAmount > 0 && (
                          <p className="text-amber-700">Refunded: {formatPrice(p.refundedAmount)}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="rounded bg-muted px-2 py-0.5 font-medium">{p.status}</span>
                        {p.failureReason && (
                          <p className="mt-1 max-w-[200px] text-[11px] text-destructive">
                            {p.failureReason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <RefundPaymentButton
                          orderNumber={p.orderNumber}
                          maxRefundableInr={maxRefundable}
                          disabled={!refundable}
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
