'use client'

import { useState, useTransition } from 'react'
import { Check, Loader2, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/frontend/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/frontend/components/ui/dialog'
import { deleteReviewAction, moderateReviewAction } from '@/frontend/lib/admin-api'
import type { ReviewStatus } from '@/shared/types/commerce'

export function ReviewModerationControls({
  reviewId,
  status,
}: {
  reviewId: string
  status: ReviewStatus
}) {
  const [pending, startTransition] = useTransition()
  const [deleteOpen, setDeleteOpen] = useState(false)

  function setStatus(next: ReviewStatus) {
    startTransition(async () => {
      const res = await moderateReviewAction(reviewId, next)
      if (res.ok) toast.success(res.message)
      else toast.error(res.message)
    })
  }

  function remove() {
    startTransition(async () => {
      const res = await deleteReviewAction(reviewId)
      if (res.ok) {
        toast.success(res.message)
        setDeleteOpen(false)
      } else {
        toast.error(res.message)
      }
    })
  }

  return (
    <div className="flex items-center gap-1.5">
      {status !== 'approved' && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => setStatus('approved')}
          className="h-8 gap-1 text-xs text-emerald-700"
        >
          <Check className="h-3.5 w-3.5" />
          Approve
        </Button>
      )}
      {status !== 'rejected' && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => setStatus('rejected')}
          className="h-8 gap-1 text-xs text-amber-700"
        >
          <X className="h-3.5 w-3.5" />
          Reject
        </Button>
      )}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogTrigger
          render={
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              aria-label="Delete review"
              className="h-8 px-2 text-destructive hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          }
        />
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete this review?</DialogTitle>
            <DialogDescription>
              This permanently removes the customer review from the store and database.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={remove} disabled={pending}>
              {pending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Delete Review
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
