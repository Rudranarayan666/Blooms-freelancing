'use client'

import { useState, useTransition } from 'react'
import { Loader2, Truck } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { PAYMENT_STATUSES, type Order, type PaymentStatus } from '@/types/order'
import { updateOrderFulfillment } from '@/app/admin/dashboard/actions'

export function OrderFulfillmentPopover({ order }: { order: Order }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(
    order.paymentStatus ?? 'pending',
  )

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('orderNumber', order.orderNumber)
    fd.set('paymentStatus', paymentStatus)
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

  return (
    <Dialog open={open} onOpenChange={setOpen}>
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
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`pay-${order.orderNumber}`}>Payment Status</Label>
            <select
              id={`pay-${order.orderNumber}`}
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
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
              defaultValue={order.substitutionNote}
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
