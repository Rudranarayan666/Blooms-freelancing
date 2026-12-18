'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import dynamic from 'next/dynamic'
import { Loader2, MessageSquarePlus, ShieldCheck, Star, Upload } from 'lucide-react'
import { toast } from 'sonner'
import type { ReviewRecord } from '@/shared/types/commerce'
import { apiFetch } from '@/frontend/lib/api-client'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { cn } from '@/frontend/lib/utils'

const AuthModal = dynamic(
  () => import('@/frontend/features/auth/components/auth-modal').then((m) => m.AuthModal),
  { ssr: false },
)

export function ProductReviews({
  productSlug,
  productName,
  initialReviews,
}: {
  productSlug: string
  productName: string
  initialReviews: ReviewRecord[]
}) {
  const [reviews, setReviews] = useState<ReviewRecord[]>(initialReviews)
  const [reviewsLoading, setReviewsLoading] = useState(true)
  const [reviewsError, setReviewsError] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    apiFetch(`/api/reviews?productSlug=${encodeURIComponent(productSlug)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('load failed'))))
      .then((data: { reviews?: ReviewRecord[] } | null) => {
        if (!cancelled) {
          if (Array.isArray(data?.reviews)) setReviews(data.reviews)
          setReviewsError(false)
        }
      })
      .catch(() => {
        if (!cancelled) setReviewsError(true)
      })
      .finally(() => {
        if (!cancelled) setReviewsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [productSlug, refreshTick])
  const [formOpen, setFormOpen] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [authIntent, setAuthIntent] = useState<'photo' | 'submit'>('submit')
  const [submitting, setSubmitting] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  const [customerName, setCustomerName] = useState('')
  const [rating, setRating] = useState(5)
  const [title, setTitle] = useState('')
  const [comment, setComment] = useState('')
  const [imageUrl, setImageUrl] = useState('')

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : null

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Please upload a review photo under 5MB.')
      return
    }
    setUploadingPhoto(true)
    try {
      const fd = new FormData()
      fd.set('purpose', 'review')
      fd.set('file', file)
      const res = await apiFetch('/api/upload', { method: 'POST', body: fd })
      if (res.status === 401) {
        setAuthIntent('photo')
        setAuthOpen(true)
        toast.info('Please sign in first to attach a review photo.')
        return
      }
      const body = (await res.json().catch(() => null)) as { url?: string; error?: string } | null
      if (!res.ok || !body?.url) {
        toast.error(body?.error || 'Could not upload review photo.')
        return
      }
      setImageUrl(body.url)
      toast.success('Photo attached to review.')
    } catch {
      toast.error('Network error uploading photo. Please try again.')
    } finally {
      setUploadingPhoto(false)
      e.target.value = ''
    }
  }

  async function submitReviewRequest(): Promise<boolean> {
    setSubmitting(true)
    try {
      const res = await apiFetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productSlug,
          customerName,
          rating,
          title,
          comment,
          images: imageUrl.trim() ? [imageUrl.trim()] : [],
        }),
      })
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean
        error?: string
        message?: string
      } | null

      if (res.status === 401) {
        setAuthIntent('submit')
        setAuthOpen(true)
        return false
      }
      if (!res.ok) {
        toast.error(body?.error || 'Could not submit your review.')
        return false
      }
      toast.success(body?.message || 'Thank you! Your review has been received.')
      setTitle('')
      setComment('')
      setImageUrl('')
      setFormOpen(false)
      setRefreshTick((t) => t + 1)
      return true
    } catch {
      toast.error('Network error submitting review. Please try again.')
      return false
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!customerName.trim() || comment.trim().length < 5) {
      toast.error('Please enter your name and share a few words about your order.')
      return
    }
    await submitReviewRequest()
  }

  return (
    <section className="mt-14 border-t border-border pt-10 md:mt-16" aria-labelledby="reviews-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="reviews-heading" className="text-xl font-normal tracking-tight text-foreground sm:text-2xl">
            Customer Reviews
          </h2>
          {avgRating ? (
            <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-0.5 text-amber-500">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    className={cn(
                      'h-4 w-4',
                      i < Math.round(Number(avgRating))
                        ? 'fill-amber-400 text-amber-500'
                        : 'text-zinc-300',
                    )}
                  />
                ))}
              </span>
              <span className="font-semibold text-foreground">{avgRating}</span>
              <span>based on {reviews.length} customer review{reviews.length === 1 ? '' : 's'}</span>
            </div>
          ) : reviewsLoading ? (
            <p className="mt-1 text-sm text-muted-foreground">Loading customer reviews...</p>
          ) : reviewsError ? (
            <p className="mt-1 text-sm text-muted-foreground">
              Customer reviews are temporarily unavailable. Please try again later.
            </p>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              Be the first to review {productName}. Sign in to share your experience.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="inline-flex h-10 items-center gap-2 rounded-full border border-foreground px-5 text-xs font-medium text-foreground transition-colors hover:bg-foreground hover:text-white"
        >
          <MessageSquarePlus className="h-4 w-4" />
          {formOpen ? 'Close Review Form' : 'Write a Review'}
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="mt-6 space-y-4 border border-border bg-blush-soft/60 p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-foreground">Share your experience</h3>
            <span className="text-xs text-muted-foreground">
              Published after a quick quality check
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="review-name" className="mb-1 block text-xs font-semibold text-foreground">
                Your Name *
              </label>
              <input
                id="review-name"
                type="text"
                required
                maxLength={80}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Sana K."
                className="h-10 w-full border border-border bg-white px-3 text-sm outline-none focus:border-foreground"
              />
            </div>

            <div>
              <span className="mb-1 block text-xs font-semibold text-foreground">Your Rating *</span>
              <div className="flex h-10 items-center gap-1.5" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={`${value} star${value === 1 ? '' : 's'}`}
                    aria-pressed={rating === value}
                    onClick={() => setRating(value)}
                    className="rounded p-1 transition-transform hover:scale-110"
                  >
                    <Star
                      className={cn(
                        'h-5 w-5',
                        value <= rating ? 'fill-amber-400 text-amber-500' : 'text-zinc-300',
                      )}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="review-title" className="mb-1 block text-xs font-semibold text-foreground">
              Headline (Optional)
            </label>
            <input
              id="review-title"
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Loved the wrapping & fresh petals!"
              className="h-10 w-full border border-border bg-white px-3 text-sm outline-none focus:border-foreground"
            />
          </div>

          <div>
            <label htmlFor="review-comment" className="mb-1 block text-xs font-semibold text-foreground">
              Your Review *
            </label>
            <textarea
              id="review-comment"
              rows={3}
              required
              minLength={5}
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Tell others about packaging quality, freshness, or gifting reaction..."
              className="w-full border border-border bg-white px-3 py-2 text-sm outline-none focus:border-foreground"
            />
          </div>

          <div>
            <label htmlFor="review-photo-upload" className="mb-1 block text-xs font-semibold text-foreground">
              Attach Gift Photo (Optional, JPG/PNG/WebP up to 5MB)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <label
                htmlFor="review-photo-upload"
                className="inline-flex h-10 cursor-pointer items-center gap-2 border border-border bg-white px-4 text-xs font-medium text-foreground hover:border-foreground"
              >
                {uploadingPhoto ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {uploadingPhoto ? 'Uploading...' : imageUrl ? 'Change Photo' : 'Upload Photo'}
              </label>
              <input
                id="review-photo-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePhotoUpload}
                className="sr-only"
              />
              {imageUrl && (
                <span className="text-xs font-medium text-emerald-700">Photo uploaded cleanly</span>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || uploadingPhoto}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-cta px-6 text-xs font-semibold text-white transition-colors hover:bg-cta-hover disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Submit Review
          </button>
        </form>
      )}

      {reviews.length > 0 && (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {reviews.map((review) => {
            const photo = review.images?.[0]
            return (
              <article key={review.id} className="border border-border bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-foreground">{review.customerName}</span>
                    {review.verifiedPurchase && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        <ShieldCheck className="h-3 w-3" /> Verified Buyer
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(review.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </div>

                <div className="mt-1.5 flex items-center gap-0.5 text-amber-500">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={cn(
                        'h-3.5 w-3.5',
                        i < review.rating ? 'fill-amber-400 text-amber-500' : 'text-zinc-300',
                      )}
                    />
                  ))}
                </div>

                {review.title && (
                  <p className="mt-2 text-sm font-semibold text-foreground">{review.title}</p>
                )}
                <p className="mt-1 text-sm leading-relaxed text-foreground/85">{review.comment}</p>

                {photo && (
                  <div className="relative mt-3 h-24 w-24 overflow-hidden border border-border bg-blush-soft">
                    <Image
                      src={photo}
                      alt={`Photo of ${productName} shared by ${review.customerName}`}
                      fill
                      unoptimized={isUnoptimizedImageSrc(photo)}
                      sizes="96px"
                      className="object-cover"
                    />
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {authOpen && (
        <AuthModal
          isOpen={authOpen}
          onClose={() => setAuthOpen(false)}
          onSuccess={() => {
            setAuthOpen(false)
            if (authIntent === 'photo') {
              toast.success('Signed in! Now select your photo again to attach it.')
              return
            }
            void submitReviewRequest()
          }}
        />
      )}
    </section>
  )
}
