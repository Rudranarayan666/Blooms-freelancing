'use client'

import { useTransition } from 'react'
import { Check, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/frontend/components/ui/button'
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

  function setStatus(next: ReviewStatus) {
    startTransition(async () => {
      const res = await moderateReviewAction(reviewId, next)
      if (res.ok) toast.success(res.message)
      else toast.error(res.message)
    })
  }

  function remove() {
    if (!window.confirm('Delete this customer review permanently?')) return
    startTransition(async () => {
      const res = await deleteReviewAction(reviewId)
      if (res.ok) toast.success(res.message)
      else toast.error(res.message)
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
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={remove}
        aria-label="Delete review"
        className="h-8 px-2 text-destructive hover:text-destructive"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}
