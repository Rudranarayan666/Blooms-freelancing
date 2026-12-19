'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/frontend/components/ui/select'
import { ALLOWED_ORDER_STATUS_TRANSITIONS, type OrderStatus } from '@/shared/types/order'
import { updateOrderStatus } from '@/frontend/lib/admin-api'

const LABELS: Record<OrderStatus, string> = {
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

export function StatusSelect({
  orderNumber,
  status,
}: {
  orderNumber: string
  status: OrderStatus
}) {
  const [pending, startTransition] = useTransition()
  const [optimisticStatus, setOptimisticStatus] = useState<OrderStatus | null>(null)

  function onChange(next: string | null) {
    if (!next) return
    const nextStatus = next as OrderStatus
    setOptimisticStatus(nextStatus)
    startTransition(async () => {
      try {
        const res = await updateOrderStatus(orderNumber, nextStatus)
        if (res.ok) {
          toast.success(res.message)
        } else {
          toast.error(res.message)
        }
      } finally {
        setOptimisticStatus(null)
      }
    })
  }

  return (
    <Select value={optimisticStatus ?? status} onValueChange={onChange} disabled={pending}>
      <SelectTrigger className="h-8 w-[160px] text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Array.from(new Set<OrderStatus>([status, ...(ALLOWED_ORDER_STATUS_TRANSITIONS[status] ?? [])])).map((s) => (
          <SelectItem key={s} value={s} className="text-xs">
            {LABELS[s]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
