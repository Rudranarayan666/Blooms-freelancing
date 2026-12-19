'use client'

import { useState, useTransition } from 'react'
import { Loader2, RefreshCw, Send, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/frontend/components/ui/button'
import { Input } from '@/frontend/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/frontend/components/ui/dialog'
import {
  approveDispatchAction,
  cancelShipmentAction,
  dispatchShiprocketAction,
  syncTrackingAction,
} from '@/frontend/lib/admin-api'

export function ShipmentOpsControls({
  orderNumber,
  dispatchApproved,
  awbCode,
  shipmentStatus,
  canApproveDispatch = true,
}: {
  orderNumber: string
  dispatchApproved: boolean
  awbCode?: string
  shipmentStatus?: string
  canApproveDispatch?: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [courierId, setCourierId] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)

  const canCancelShipment =
    dispatchApproved &&
    Boolean(shipmentStatus) &&
    shipmentStatus !== 'not-created' &&
    shipmentStatus !== 'cancelled' &&
    shipmentStatus !== 'delivered'

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!dispatchApproved && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || !canApproveDispatch}
          title={!canApproveDispatch ? 'Full payment must be collected before approving dispatch.' : undefined}
          onClick={() => {
            startTransition(async () => {
              const res = await approveDispatchAction(orderNumber)
              if (res.ok) toast.success(res.message)
              else toast.error(res.message)
            })
          }}
          className="h-8 text-xs"
        >
          {pending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          1. Approve Dispatch
        </Button>
      )}

      {dispatchApproved && !awbCode && shipmentStatus !== 'cancelled' && (
        <div className="flex items-center gap-1.5">
          <Input
            type="number"
            min={1}
            placeholder="Courier ID (opt)"
            value={courierId}
            onChange={(e) => setCourierId(e.target.value)}
            className="h-8 w-28 text-xs"
          />
          <Button
            type="button"
            size="sm"
            disabled={pending || !canApproveDispatch}
            onClick={() => {
              startTransition(async () => {
                const parsedCourier = courierId.trim() ? Number(courierId) : undefined
                const res = await dispatchShiprocketAction(orderNumber, parsedCourier)
                if (res.ok) toast.success(res.message)
                else toast.error(res.message)
              })
            }}
            className="h-8 gap-1.5 text-xs"
          >
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            2. Dispatch Shiprocket
          </Button>
        </div>
      )}

      {awbCode && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => {
            startTransition(async () => {
              const res = await syncTrackingAction(orderNumber)
              if (res.ok) toast.success(res.message)
              else toast.error(res.message)
            })
          }}
          className="h-8 gap-1.5 text-xs"
        >
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Sync Tracking
        </Button>
      )}

      {canCancelShipment && (
        <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <DialogTrigger
            render={
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={pending}
                className="h-8 gap-1 text-xs text-destructive hover:text-destructive"
              >
                <XCircle className="h-3.5 w-3.5" />
                Cancel
              </Button>
            }
          />
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>Cancel shipment for #{orderNumber}?</DialogTitle>
              <DialogDescription>
                This will cancel the shipment booking in Shiprocket. You can re-dispatch later if needed.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCancelOpen(false)} disabled={pending}>
                Keep Shipment
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={pending}
                onClick={() => {
                  startTransition(async () => {
                    const res = await cancelShipmentAction(orderNumber)
                    if (res.ok) {
                      toast.success(res.message)
                      setCancelOpen(false)
                    } else {
                      toast.error(res.message)
                    }
                  })
                }}
              >
                {pending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Confirm Cancel
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
