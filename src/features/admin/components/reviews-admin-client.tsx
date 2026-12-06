'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Check, ExternalLink, Loader2, ShieldCheck, Star, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import type { ProductReview, ReviewStatus } from '@/types/catalog'
import { deleteReview, moderateReview } from '@/app/admin/dashboard/actions'
import { isUnoptimizedImageSrc } from '@/lib/format'
import { Badge } from '@/components/ui/badge'

export function ReviewsAdminClient({
  reviews: initialReviews,
  dbOn,
}: {
  reviews: ProductReview[]
  dbOn: boolean
}) {
  const [reviews, setReviews] = useState(initialReviews)
  const [filter, setFilter] = useState<'all' | ReviewStatus>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const filtered = reviews.filter((r) => (filter === 'all' ? true : r.status === filter))
  const pendingCount = reviews.filter((r) => r.status === 'pending').length

  function handleModerate(review: ProductReview, status: ReviewStatus) {
    setBusyId(review.id)
    startTransition(async () => {
      try {
        const res = await moderateReview(review.id, status, review.productSlug)
        if (res.ok) {
          setReviews((prev) =>
            prev.map((item) => (item.id === review.id ? { ...item, status } : item)),
          )
          toast.success(res.message)
        } else {
          toast.error(res.message)
        }
      } finally {
        setBusyId(null)
      }
    })
  }

  function handleDelete(review: ProductReview) {
    setBusyId(review.id)
    startTransition(async () => {
      try {
        const res = await deleteReview(review.id, review.productSlug)
        if (res.ok) {
          setReviews((prev) => prev.filter((item) => item.id !== review.id))
          toast.success(res.message)
        } else {
          toast.error(res.message)
        }
      } finally {
        setBusyId(null)
      }
    })
  }

  return (
    <div className="space-y-4">
      {!dbOn && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm text-foreground">
          Connect MongoDB (<code className="rounded bg-muted px-1">MONGODB_URI</code>) to receive and moderate customer product reviews.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-colors ${
                filter === tab
                  ? 'bg-foreground text-white'
                  : 'border border-border bg-white text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab}
              {tab === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">
          Showing {filtered.length} of {reviews.length} customer reviews
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No customer reviews match the selected filter yet.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((review) => {
            const busy = busyId === review.id
            return (
              <article key={review.id} className="rounded-lg border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{review.customerName}</span>
                      {review.verifiedPurchase && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          <ShieldCheck className="h-3 w-3" /> Verified Buyer
                        </span>
                      )}
                      <Badge
                        variant={
                          review.status === 'approved'
                            ? 'secondary'
                            : review.status === 'rejected'
                              ? 'destructive'
                              : 'outline'
                        }
                        className="text-[10px] uppercase"
                      >
                        {review.status}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-0.5 text-amber-500">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`h-3.5 w-3.5 ${i < review.rating ? 'fill-amber-400 text-amber-500' : 'text-zinc-300'}`}
                          />
                        ))}
                      </span>
                      <span>·</span>
                      <Link
                        href={`/product/${review.productSlug}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        {review.productSlug} <ExternalLink className="h-3 w-3" />
                      </Link>
                      <span>·</span>
                      <span>
                        {new Date(review.createdAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {review.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleModerate(review, 'approved')}
                        className="inline-flex h-8 items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                      >
                        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                        Approve
                      </button>
                    )}
                    {review.status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleModerate(review, 'rejected')}
                        className="inline-flex h-8 items-center gap-1 rounded border border-border px-2.5 text-xs font-medium text-muted-foreground hover:border-foreground hover:text-foreground disabled:opacity-50"
                      >
                        <X className="h-3 w-3" /> Hide
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(review)}
                      className="inline-flex h-8 items-center gap-1 rounded border border-red-200 px-2.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </div>

                {review.title && (
                  <p className="mt-2 text-sm font-semibold text-foreground">{review.title}</p>
                )}
                <p className="mt-1 text-sm leading-relaxed text-foreground/85">{review.comment}</p>

                {review.imageUrl && (
                  <div className="relative mt-3 h-20 w-20 overflow-hidden rounded border border-border">
                    <Image
                      src={review.imageUrl}
                      alt={`Customer review photo by ${review.customerName}`}
                      fill
                      unoptimized={isUnoptimizedImageSrc(review.imageUrl)}
                      sizes="80px"
                      className="object-cover"
                    />
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
