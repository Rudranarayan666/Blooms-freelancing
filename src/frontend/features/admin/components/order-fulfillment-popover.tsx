'use client'

import { useState, useTransition } from 'react'
import { Loader2, RefreshCw, Send, Truck } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/frontend/components/ui/dialog'
import { Input } from '@/frontend/components/ui/input'
import { Label } from '@/frontend/components/ui/label'
import { Textarea } from '@/frontend/components/ui/textarea'
import { Button } from '@/frontend/components/ui/button'
import { PAYMENT_STATUSES, type Order, type PaymentStatus } from '@/shared/types/order'
import {
  pushOrderToShiprocket,
  syncOrderShiprocketTracking,
  updateOrderFulfillment,
} from '@/frontend/lib/admin-api'

export function OrderFulfillmentPopover({
  order,
  shiprocketOn = false,
}: {
  order: Order
  shiprocketOn?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [shiprocketBusy, setShiprocketBusy] = useState<'push' | 'sync' | null>(null)
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(
    order.paymentStatus ?? 'pending',
  )

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('orderNumber', order.orderNumber)
    if (paymentStatus !== (order.paymentStatus ?? 'pending')) {
      fd.set('paymentStatus', paymentStatus)
    }
    startTransition(async () => {
      const res = await updateOrderFulfillment(fd)
      if (res.ok) {
        toast.success(res.message)
        setOpen(false)
      } else {
        toast.error(res.message)
      }
    })
  }

  function handlePushShiprocket() {
    setShiprocketBusy('push')
    startTransition(async () => {
      try {
        const res = await pushOrderToShiprocket(order.orderNumber)
        if (res.ok) toast.success(res.message)
        else toast.error(res.message)
      } finally {
        setShiprocketBusy(null)
      }
    })
  }

  function handleSyncShiprocket() {
    setShiprocketBusy('sync')
    startTransition(async () => {
      try {
        const res = await syncOrderShiprocketTracking(order.orderNumber)
        if (res.ok) toast.success(res.message)
        else toast.error(res.message)
      } finally {
        setShiprocketBusy(null)
      }
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setPaymentStatus(order.paymentStatus ?? 'pending')
      }}
    >
      <DialogTrigger
        render={
          <button
            type="button"
            className="mt-1.5 inline-flex items-center gap-1 rounded border border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:border-primary hover:text-primary"
          >
            <Truck className="h-3 w-3" />
            Payment &amp; Tracking
          </button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Order #{order.orderNumber} Fulfillment</DialogTitle>
          <DialogDescription>
            Update prepaid confirmation status, courier tracking link, or substitution notes.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="rounded-md border border-border bg-blush-soft/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-foreground">
                  Shiprocket Manual Dispatch
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {order.awbCode || (order.shipmentStatus && order.shipmentStatus !== 'not-created')
                    ? `Shipment: ${order.shipmentStatus || 'created'}${order.awbCode ? ` · AWB ${order.awbCode}` : ''}`
                    : shiprocketOn
                      ? 'Create an order in Shiprocket when ready to ship.'
                      : 'Add SHIPROCKET_EMAIL & SHIPROCKET_PASSWORD in Render to activate.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {!order.awbCode &&
                  order.shipmentStatus !== 'cancelled' &&
                  order.shipmentStatus !== 'delivered' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={
                      !shiprocketOn ||
                      pending ||
                      shiprocketBusy !== null ||
                      order.paymentStatus !== 'paid' ||
                      (order.outstandingBalance ?? 0) > 0 ||
                      ['cancelled', 'refunded'].includes(order.status)
                    }
                    onClick={handlePushShiprocket}
                    className="h-8 gap-1 text-xs"
                  >
                    {shiprocketBusy === 'push' ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Send className="h-3 w-3" />
                    )}
                    Push to Shiprocket
                  </Button>
                )}
                {order.awbCode && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!shiprocketOn || pending || shiprocketBusy !== null}
                    onClick={handleSyncShiprocket}
                    className="h-8 gap-1 text-xs"
                  >
                    {shiprocketBusy === 'sync' ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    Sync Tracking
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`pay-${order.orderNumber}`}>Payment Status</Label>
            <select
              id={`pay-${order.orderNumber}`}
              value={paymentStatus}
              disabled={
                ['paid', 'refunded', 'partially-refunded'].includes(order.paymentStatus ?? '') ||
                ['cancelled', 'refunded'].includes(order.status) ||
                Boolean(order.isPartialPaymentOrder)
              }
              onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
            >
              {PAYMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`courier-${order.orderNumber}`}>Courier Name</Label>
              <Input
                id={`courier-${order.orderNumber}`}
                name="courierName"
                defaultValue={order.courierName}
                placeholder="e.g. Delhivery / Porter"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`awb-${order.orderNumber}`}>AWB / Ref Code</Label>
              <Input
                id={`awb-${order.orderNumber}`}
                name="awbCode"
                defaultValue={order.awbCode}
                placeholder="Optional AWB"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`track-${order.orderNumber}`}>Tracking URL (Optional)</Label>
            <Input
              id={`track-${order.orderNumber}`}
              name="trackingUrl"
              type="url"
              defaultValue={order.trackingUrl}
              placeholder="https://..."
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`sub-${order.orderNumber}`}>Studio / Substitution Note</Label>
            <Textarea
              id={`sub-${order.orderNumber}`}
              name="substitutionNote"
              rows={2}
              defaultValue={order.substitutionRecord?.note || ''}
              placeholder="e.g. Confirmed pink wrapper substitute on WhatsApp"
            />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending} className="gap-2">
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Update
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
