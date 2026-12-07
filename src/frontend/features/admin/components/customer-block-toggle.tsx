'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import { Switch } from '@/frontend/components/ui/switch'
import { toggleCustomerBlockAction } from '@/app/admin/dashboard/actions'

export function CustomerBlockToggle({
  uid,
  blocked,
}: {
  uid: string
  blocked: boolean
}) {
  const [pending, startTransition] = useTransition()
  return (
    <div className="flex items-center gap-2">
      <Switch
        checked={blocked}
        disabled={pending}
        onCheckedChange={(next) => {
          startTransition(async () => {
            const res = await toggleCustomerBlockAction(uid, next)
            if (res.ok) toast.success(res.message)
            else toast.error(res.message)
          })
        }}
        aria-label={`Block customer ${uid}`}
      />
      <span className="text-xs text-muted-foreground">{blocked ? 'Blocked' : 'Active'}</span>
    </div>
  )
}
