'use client'

import { useMemo, useState, useTransition } from 'react'
import {
  CheckCircle2,
  Download,
  FileText,
  IndianRupee,
  MessageCircle,
  PackageOpen,
  Phone,
  Printer,
  Search,
} from 'lucide-react'
import { toast } from 'sonner'
import { escapeCsvCell, formatPrice } from '@/frontend/lib/format'
import { whatsappLink } from '@/shared/config/site'
import {
  ORDER_STATUSES,
  type OfflineCollectionMethod,
  type Order,
} from '@/shared/types/order'
import {
  deleteOrder,
  markOrderPaid,
  recordOfflineBalanceAction,
} from '@/frontend/lib/admin-api'
import { StatusSelect } from '@/frontend/features/admin/components/status-select'
import { OrderFulfillmentPopover } from '@/frontend/features/admin/components/order-fulfillment-popover'
import { ApproveDispatchButton } from '@/frontend/features/admin/components/order-ops-controls'
import { DeleteButton } from '@/frontend/features/admin/components/delete-button'
import { Badge } from '@/frontend/components/ui/badge'
import { Button } from '@/frontend/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/frontend/components/ui/dialog'
import { Input } from '@/frontend/components/ui/input'
import { Label } from '@/frontend/components/ui/label'
import { cn } from '@/frontend/lib/utils'

const STATUS_LABELS: Record<string, string> = {
  all: 'All orders',
  pending: 'Pending',
  confirmed: 'Confirmed',
  preparing: 'Preparing',
  'ready-for-dispatch': 'Ready for dispatch',
  'out-for-delivery': 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  'sent-via-whatsapp': 'Sent via WhatsApp',
}

const ORDERS_PAGE_SIZE = 25

export function OrdersAdminClient({
  orders,
  dbOn,
  shiprocketOn = false,
  canCollectBalance = true,
}: {
  orders: Order[]
  dbOn: boolean
  shiprocketOn?: boolean
  canCollectBalance?: boolean
}) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [paymentFilter, setPaymentFilter] = useState<string>('all')
  const [page, setPage] = useState(1)
  const [slipOrder, setSlipOrder] = useState<Order | null>(null)
  const [balanceModalOrder, setBalanceModalOrder] = useState<Order | null>(null)
  const [balanceAmount, setBalanceAmount] = useState('')
  const [balanceMethod, setBalanceMethod] = useState<OfflineCollectionMethod>('cash-at-handover')
  const [balanceRef, setBalanceRef] = useState('')
  const [balanceNote, setBalanceNote] = useState('')
  const [busyOrder, setBusyOrder] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const metrics = useMemo(() => {
    const paid = orders.filter(
      (o) =>
        (o.paymentStatus === 'paid' || o.paymentStatus === 'partially-refunded') &&
        o.status !== 'refunded',
    )
    const needsAction = orders.filter(
      (o) => o.status === 'pending' || o.status === 'confirmed' || o.status === 'preparing',
    )
    const revenue = paid.reduce((sum, o) => {
      if (o.isPartialPaymentOrder || o.paymentStatus === 'partially-refunded') {
        return sum + (o.onlinePaidAmount ?? 0) + (o.offlineCollectedAmount ?? 0)
      }
      return sum + (o.totalAmount ?? o.subtotal)
    }, 0)
    return {
      total: orders.length,
      paidCount: paid.length,
      needsActionCount: needsAction.length,
      revenue,
    }
  }, [orders])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false
      if (paymentFilter !== 'all' && (o.paymentStatus ?? 'pending') !== paymentFilter) return false
      if (q) {
        const hay = `${o.orderNumber} ${o.customer.name || ''} ${o.customer.phone || ''} ${o.customer.city || ''} ${o.items.map((i) => i.name).join(' ')}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [orders, query, statusFilter, paymentFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / ORDERS_PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const paginatedOrders = useMemo(
    () =>
      filtered.slice((currentPage - 1) * ORDERS_PAGE_SIZE, currentPage * ORDERS_PAGE_SIZE),
    [filtered, currentPage],
  )

  function handleMarkPaid(orderNumber: string) {
    setBusyOrder(orderNumber)
    startTransition(async () => {
      try {
        const res = await markOrderPaid(orderNumber)
        if (res.ok) toast.success(res.message)
        else toast.error(res.message)
      } finally {
        setBusyOrder(null)
      }
    })
  }

  function handleRecordOfflineBalance(e: React.FormEvent) {
    e.preventDefault()
    if (!balanceModalOrder) return
    const num = Number(balanceAmount)
    if (!Number.isFinite(num) || num <= 0) {
      toast.error('Enter a valid collected amount.')
      return
    }
    startTransition(async () => {
      const res = await recordOfflineBalanceAction({
        orderNumber: balanceModalOrder.orderNumber,
        amount: num,
        method: balanceMethod,
        referenceNumber: balanceRef.trim(),
        note: balanceNote.trim(),
      })
      if (res.ok) {
        toast.success(res.message)
        setBalanceModalOrder(null)
        setBalanceAmount('')
        setBalanceRef('')
        setBalanceNote('')
      } else {
        toast.error(res.message)
      }
    })
  }

  function handleExportCsv() {
    if (!filtered.length) {
      toast.error('No orders in current filter to export.')
      return
    }
    const header = [
      'Order Number',
      'Date',
      'Customer Name',
      'Phone',
      'Address',
      'City',
      'Pincode',
      'Items',
      'Subtotal (INR)',
      'Coupon Code',
      'Discount (INR)',
      'Delivery (INR)',
      'Partial Payment Fee (INR)',
      'Total (INR)',
      'Paid (INR)',
      'Balance Due (INR)',
      'Payment Method',
      'Payment Status',
      'Order Status',
      'Courier',
      'AWB',
      'Notes',
    ]
    const rows = filtered.map((o) => [
      escapeCsvCell(o.orderNumber),
      escapeCsvCell(new Date(o.createdAt).toLocaleString('en-IN')),
      escapeCsvCell(o.customer.name),
      escapeCsvCell(o.customer.phone),
      escapeCsvCell(o.customer.address),
      escapeCsvCell(o.customer.city),
      escapeCsvCell(o.customer.pincode),
      escapeCsvCell(o.items.map((i) => `${i.quantity}x ${i.name}`).join('; ')),
      escapeCsvCell(o.subtotal),
      escapeCsvCell(o.couponCode ?? ''),
      escapeCsvCell(o.discountAmount ?? 0),
      escapeCsvCell(o.shippingFee ?? 0),
      escapeCsvCell(o.partialPaymentFee ?? 0),
      escapeCsvCell(o.totalAmount ?? o.subtotal),
      escapeCsvCell((o.onlinePaidAmount ?? 0) + (o.offlineCollectedAmount ?? 0)),
      escapeCsvCell(o.outstandingBalance ?? 0),
      escapeCsvCell(o.paymentMethod ?? 'prepaid-whatsapp'),
      escapeCsvCell(o.paymentStatus ?? 'pending'),
      escapeCsvCell(o.status),
      escapeCsvCell(o.courierName),
      escapeCsvCell(o.awbCode),
      escapeCsvCell(o.customer.notes),
    ])
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `bloom-blossom-orders-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${filtered.length} order(s).`)
  }

  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
        <PackageOpen className="h-8 w-8 text-muted-foreground" aria-hidden />
        <p className="mt-3 font-medium text-foreground">No orders yet</p>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          {dbOn
            ? 'Orders placed at checkout will appear here in real time.'
            : 'Connect MongoDB (set MONGODB_URI) to receive and manage live orders.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Total Orders</p>
          <p className="mt-1 text-xl font-semibold text-foreground">{metrics.total}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Needs Action</p>
          <p className="mt-1 text-xl font-semibold text-foreground">{metrics.needsActionCount}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Prepaid Confirmed</p>
          <p className="mt-1 text-xl font-semibold text-emerald-700">{metrics.paidCount}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <p className="text-xs text-muted-foreground">Collected Revenue</p>
          <p className="mt-1 text-xl font-semibold text-foreground">{formatPrice(metrics.revenue)}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
              placeholder="Search order #, customer name, phone, city, or item..."
              className="pl-9"
            />
          </div>
          <select
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value)
              setPage(1)
            }}
            aria-label="Filter by payment status"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          >
            <option value="all">All payment states</option>
            <option value="paid">Paid</option>
            <option value="pending">Payment Pending</option>
            <option value="partially-refunded">Partially Refunded</option>
            <option value="failed">Failed</option>
            <option value="refunded">Refunded</option>
          </select>
          <Button type="button" variant="outline" size="sm" onClick={handleExportCsv} className="gap-1.5">
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(['all', ...ORDER_STATUSES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter(st)
                setPage(1)
              }}
              className={cn(
                'rounded-full border px-3 py-1 font-medium transition-colors',
                statusFilter === st
                  ? 'border-foreground bg-foreground text-white'
                  : 'border-border bg-background text-muted-foreground hover:border-foreground/50 hover:text-foreground',
              )}
            >
              {STATUS_LABELS[st] || st}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Order</th>
                <th className="px-4 py-3 font-medium">Customer &amp; Notes</th>
                <th className="px-4 py-3 font-medium">Items</th>
                <th className="px-4 py-3 font-medium">Payment</th>
                <th className="px-4 py-3 font-medium">Status &amp; Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paginatedOrders.map((o) => {
                const customerWhatsappMsg = `Hi ${o.customer.name || 'there'}, this is Bloom Blossom regarding your order #${o.orderNumber}.`
                const isPaid = o.paymentStatus === 'paid'
                const isBusy = busyOrder === o.orderNumber

                return (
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
                      <button
                        type="button"
                        onClick={() => setSlipOrder(o)}
                        className="mt-1.5 inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] font-medium text-foreground hover:border-foreground"
                      >
                        <FileText className="h-3 w-3" />
                        Slip / Details
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{o.customer.name || '—'}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        {o.customer.phone && (
                          <a
                            href={`tel:+91${o.customer.phone.replace(/\D/g, '').slice(-10)}`}
                            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                          >
                            <Phone className="h-3 w-3" />
                            {o.customer.phone}
                          </a>
                        )}
                        {o.customer.phone && (
                          <a
                            href={whatsappLink(customerWhatsappMsg, o.customer.phone)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3 w-3" />
                            WhatsApp
                          </a>
                        )}
                      </div>
                      {o.customer.address && (
                        <p className="mt-1 max-w-[240px] text-xs text-muted-foreground">
                          {o.customer.address}
                          {o.customer.city ? `, ${o.customer.city}` : ''}
                          {o.customer.pincode ? ` – ${o.customer.pincode}` : ''}
                        </p>
                      )}
                      {o.customer.notes && (
                        <p className="mt-1.5 max-w-[240px] rounded bg-blush-soft px-2 py-1 text-[11px] text-plum">
                          <span className="font-semibold">Gift / Slot Note:</span> {o.customer.notes}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      <ul className="space-y-1">
                        {o.items.map((it, idx) => (
                          <li key={`${it.slug}-${idx}`}>
                            <span>
                              {it.quantity} × {it.name}
                            </span>
                            {it.hamperDetails?.addons && it.hamperDetails.addons.length > 0 && (
                              <span className="block text-[11px] text-muted-foreground/90">
                                + {it.hamperDetails.addons.map((a) => `${a.quantity}x ${a.name}`).join(', ')}
                              </span>
                            )}
                            {it.personalisation?.giftNote && (
                              <span className="block text-[11px] italic text-plum">
                                Card: &ldquo;{it.personalisation.giftNote}&rdquo;
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium tabular-nums text-foreground">
                        {formatPrice(o.totalAmount ?? o.subtotal)}
                      </p>
                      {Boolean(o.shippingFee && o.shippingFee > 0) && (
                        <p className="text-[11px] text-muted-foreground">
                          incl. {formatPrice(o.shippingFee!)} delivery
                        </p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <Badge
                          variant={isPaid ? 'secondary' : 'outline'}
                          className="text-[10px] uppercase"
                        >
                          {o.paymentStatus ?? 'pending'}
                        </Badge>
                        {o.paymentMethod && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            {o.paymentMethod === 'razorpay' ? 'Razorpay' : 'WhatsApp Prepaid'}
                          </span>
                        )}
                        {o.refundRequired && (
                          <Badge variant="destructive" className="text-[10px] uppercase">
                            Refund required
                          </Badge>
                        )}
                      </div>
                      {(o.isPartialPaymentOrder || (o.outstandingBalance ?? 0) > 0) && (
                        <div className="mt-1.5 rounded bg-blush-soft px-2 py-1 text-[11px] text-plum">
                          <p>
                            Paid: {formatPrice((o.onlinePaidAmount ?? 0) + (o.offlineCollectedAmount ?? 0))} ·{' '}
                            <strong>Due: {formatPrice(o.outstandingBalance ?? 0)}</strong>
                          </p>
                          <p className="text-[10px] uppercase">
                            Ledger: {o.paymentLedgerStatus || 'UNPAID'}
                          </p>
                        </div>
                      )}
                      {canCollectBalance && o.isPartialPaymentOrder && (o.outstandingBalance ?? 0) > 0 && o.status !== 'cancelled' && o.status !== 'refunded' && (
                        <button
                          type="button"
                          onClick={() => {
                            setBalanceModalOrder(o)
                            setBalanceAmount(String(o.outstandingBalance ?? 0))
                            setBalanceMethod('cash-at-handover')
                            setBalanceRef('')
                            setBalanceNote('')
                          }}
                          className="mt-1.5 inline-flex items-center gap-1 rounded border border-plum/40 bg-white px-2 py-0.5 text-[11px] font-semibold text-plum hover:bg-blush-soft"
                        >
                          <IndianRupee className="h-3 w-3" />
                          Mark Balance Received
                        </button>
                      )}
                      {!isPaid &&
                        !o.isPartialPaymentOrder &&
                        canCollectBalance &&
                        !['cancelled', 'refunded'].includes(o.status) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleMarkPaid(o.orderNumber)}
                          className="mt-1.5 inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Mark Paid
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusSelect orderNumber={o.orderNumber} status={o.status} />
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <ApproveDispatchButton
                          orderNumber={o.orderNumber}
                          approved={o.dispatchApproved}
                          disabled={
                            o.status === 'cancelled' ||
                            o.status === 'refunded' ||
                            o.paymentStatus !== 'paid' ||
                            (o.outstandingBalance ?? 0) > 0
                          }
                        />
                        <OrderFulfillmentPopover order={o} shiprocketOn={shiprocketOn} />
                        {!['paid', 'partially-refunded', 'refunded'].includes(o.paymentStatus ?? '') &&
                          (o.onlinePaidAmount ?? 0) <= 0 && (
                          <DeleteButton
                            label={`order #${o.orderNumber}`}
                            onDelete={deleteOrder.bind(null, o.orderNumber)}
                          />
                        )}
                      </div>
                      {(o.awbCode || (o.shipmentStatus && o.shipmentStatus !== 'not-created')) && (
                        <span className="mt-1 block text-[11px] text-muted-foreground">
                          {o.courierName ? `${o.courierName}: ` : ''}
                          {o.awbCode ? o.awbCode : ''}
                          {o.shipmentStatus && o.shipmentStatus !== 'not-created'
                            ? ` (${o.shipmentStatus})`
                            : ''}
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                    No matching orders found for the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {filtered.length > ORDERS_PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <span>
              Showing {(currentPage - 1) * ORDERS_PAGE_SIZE + 1}–
              {Math.min(currentPage * ORDERS_PAGE_SIZE, filtered.length)} of {filtered.length} orders
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="tabular-nums font-medium text-foreground">
                Page {currentPage} of {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Order Packing Slip Modal */}
      <Dialog open={Boolean(slipOrder)} onOpenChange={(open) => !open && setSlipOrder(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {slipOrder && (
            <>
              <DialogHeader>
                <DialogTitle>Order Slip #{slipOrder.orderNumber}</DialogTitle>
                <DialogDescription>
                  Placed{' '}
                  {new Date(slipOrder.createdAt).toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-sm">
                <div className="rounded-lg border border-border bg-blush-soft p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-plum">
                    Deliver To
                  </p>
                  <p className="mt-1 font-semibold text-foreground">
                    {slipOrder.customer.name || 'Customer'} ({slipOrder.customer.phone})
                  </p>
                  {slipOrder.customer.address && (
                    <p className="mt-0.5 text-xs text-foreground/85">
                      {slipOrder.customer.address}
                      {slipOrder.customer.city ? `, ${slipOrder.customer.city}` : ''}
                      {slipOrder.customer.pincode ? ` – ${slipOrder.customer.pincode}` : ''}
                    </p>
                  )}
                </div>

                {slipOrder.customer.notes && (
                  <div className="rounded-lg border border-border bg-white p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Gift Card &amp; Instructions
                    </p>
                    <p className="mt-1 text-sm text-foreground">{slipOrder.customer.notes}</p>
                  </div>
                )}

                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Items ({slipOrder.items.length})
                  </p>
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {slipOrder.items.map((it, idx) => (
                      <li
                        key={`${it.slug}-${idx}`}
                        className="flex items-center justify-between px-3 py-2 text-xs"
                      >
                        <span>
                          <strong>{it.quantity}×</strong> {it.name}
                        </span>
                        <span className="font-semibold tabular-nums">
                          {formatPrice(it.price * it.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1 border-t border-border pt-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>{formatPrice(slipOrder.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Delivery Fee</span>
                    <span>{formatPrice(slipOrder.shippingFee ?? 0)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-foreground">
                    <span>Total ({(slipOrder.paymentStatus ?? 'pending').toUpperCase()})</span>
                    <span>{formatPrice(slipOrder.totalAmount ?? slipOrder.subtotal)}</span>
                  </div>
                </div>

                {(slipOrder.courierName || slipOrder.awbCode || slipOrder.substitutionRecord?.note) && (
                  <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                    {slipOrder.courierName && <p>Courier: {slipOrder.courierName}</p>}
                    {slipOrder.awbCode && <p>AWB / Ref: {slipOrder.awbCode}</p>}
                    {slipOrder.substitutionRecord?.note && (
                      <p className="mt-1 text-foreground">
                        Studio Note: {slipOrder.substitutionRecord.note}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => window.print()}
                    className="gap-1.5"
                  >
                    <Printer className="h-4 w-4" />
                    Print Packing Slip
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Mark Balance Received Modal (CR #1 Offline Handover Receipt) */}
      <Dialog
        open={Boolean(balanceModalOrder)}
        onOpenChange={(open) => !open && setBalanceModalOrder(null)}
      >
        <DialogContent className="sm:max-w-md">
          {balanceModalOrder && (
            <>
              <DialogHeader>
                <DialogTitle>Record Direct Balance Receipt — #{balanceModalOrder.orderNumber}</DialogTitle>
                <DialogDescription>
                  Total: {formatPrice(balanceModalOrder.totalAmount ?? balanceModalOrder.subtotal)} ·
                  Outstanding: {formatPrice(balanceModalOrder.outstandingBalance ?? 0)}
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleRecordOfflineBalance} className="space-y-3 text-sm">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bal-amt">Amount Received (₹)</Label>
                  <Input
                    id="bal-amt"
                    type="number"
                    min={1}
                    max={balanceModalOrder.outstandingBalance ?? undefined}
                    value={balanceAmount}
                    onChange={(e) => setBalanceAmount(e.target.value)}
                    required
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bal-method">Collection Method</Label>
                  <select
                    id="bal-method"
                    value={balanceMethod}
                    onChange={(e) => setBalanceMethod(e.target.value as OfflineCollectionMethod)}
                    className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="cash-at-handover">Cash Direct to Bloom Blossom</option>
                    <option value="upi-direct">UPI Direct to Studio</option>
                    <option value="bank-transfer">Bank Transfer / IMPS / NEFT</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bal-ref">Transaction / Receipt Ref (Optional)</Label>
                  <Input
                    id="bal-ref"
                    value={balanceRef}
                    onChange={(e) => setBalanceRef(e.target.value)}
                    placeholder="UPI UTR or slip number"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="bal-note">Audit Note (Optional)</Label>
                  <Input
                    id="bal-note"
                    value={balanceNote}
                    onChange={(e) => setBalanceNote(e.target.value)}
                    placeholder="Handover receipt verified by..."
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setBalanceModalOrder(null)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={pending}>
                    {pending ? 'Recording...' : 'Confirm Balance Received'}
                  </Button>
                </div>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
