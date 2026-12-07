'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/frontend/components/ui/select'
import { ORDER_STATUSES, type OrderStatus } from '@/shared/types/order'
import { updateOrderStatus } from '@/app/admin/dashboard/actions'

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

  function onChange(next: string | null) {
    if (!next) return
    startTransition(async () => {
      const res = await updateOrderStatus(orderNumber, next)
      if (res.ok) toast.success(res.message)
      else toast.error(res.message)
    })
  }

  return (
    <Select defaultValue={status} onValueChange={onChange} disabled={pending}>
      <SelectTrigger className="h-8 w-[160px] text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ORDER_STATUSES.map((s) => (
          <SelectItem key={s} value={s} className="text-xs">
            {LABELS[s]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
