'use client'

import { useState, useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Switch } from '@/frontend/components/ui/switch'
import { Button } from '@/frontend/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/frontend/components/ui/dialog'
import { toggleCustomerBlockAction } from '@/frontend/lib/admin-api'

export function CustomerBlockToggle({
  uid,
  blocked,
}: {
  uid: string
  blocked: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [confirmNext, setConfirmNext] = useState<boolean | null>(null)

  function applyToggle(next: boolean) {
    startTransition(async () => {
      const res = await toggleCustomerBlockAction(uid, next)
      if (res.ok) {
        toast.success(res.message)
        setConfirmNext(null)
      } else {
        toast.error(res.message)
      }
    })
  }

  return (
    <div className="flex items-center gap-2">
      <Switch
        checked={blocked}
        disabled={pending}
        onCheckedChange={(next) => {
          if (next) setConfirmNext(true)
          else applyToggle(false)
        }}
        aria-label={`Block customer ${uid}`}
      />
      <span className="text-xs text-muted-foreground">{blocked ? 'Blocked' : 'Active'}</span>

      <Dialog open={confirmNext === true} onOpenChange={(o) => !o && setConfirmNext(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Block this customer?</DialogTitle>
            <DialogDescription>
              Blocking will immediately revoke their active sessions and prevent new sign-ins or
              checkout until unblocked.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmNext(null)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={() => applyToggle(true)} disabled={pending}>
              {pending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Block Customer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
