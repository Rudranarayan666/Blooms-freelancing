'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import { CheckCircle2, Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/frontend/components/ui/button'
import { approveDispatchAction, reconcilePaymentsAction } from '@/app/admin/dashboard/actions'

export function ApproveDispatchButton({
  orderNumber,
  approved,
  disabled,
}: {
  orderNumber: string
  approved?: boolean
  disabled?: boolean
}) {
  const [pending, startTransition] = useTransition()

  if (approved) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Dispatch Approved
      </span>
    )
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending || disabled}
      onClick={() => {
        startTransition(async () => {
          const res = await approveDispatchAction(orderNumber)
          if (res.ok) toast.success(res.message)
          else toast.error(res.message)
        })
      }}
      className="h-8 gap-1.5 text-xs"
    >
      {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      Approve Dispatch
    </Button>
  )
}

export function ReconcilePaymentsButton() {
  const [pending, startTransition] = useTransition()

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => {
        startTransition(async () => {
          const res = await reconcilePaymentsAction()
          if (res.ok) toast.success(res.message)
          else toast.error(res.message)
        })
      }}
      className="gap-2"
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
      Reconcile Stale Payments
    </Button>
  )
}
