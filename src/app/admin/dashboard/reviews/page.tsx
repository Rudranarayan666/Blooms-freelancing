import Link from 'next/link'
import Image from 'next/image'
import { MessageSquareHeart } from 'lucide-react'
import { requireAdminSession } from '@/backend/auth/admin-auth'
import { getAdminReviewsList } from '@/backend/admin/admin-operations-service'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { ReviewModerationControls } from '@/frontend/features/admin/components/review-moderation-controls'

export const dynamic = 'force-dynamic'

export default async function ReviewsAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  await requireAdminSession()
  const { status } = await searchParams
  const reviews = await getAdminReviewsList(status)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reviews Moderation"
        description="Approve, reject, or remove customer product reviews before they appear publicly."
      />

      <div className="flex flex-wrap gap-2 text-xs">
        {[
          { label: 'All', href: '/admin/dashboard/reviews', active: !status },
          { label: 'Pending', href: '/admin/dashboard/reviews?status=pending', active: status === 'pending' },
          { label: 'Approved', href: '/admin/dashboard/reviews?status=approved', active: status === 'approved' },
          { label: 'Rejected', href: '/admin/dashboard/reviews?status=rejected', active: status === 'rejected' },
        ].map((tab) => (
          <Link
            key={tab.label}
            href={tab.href}
            className={`rounded-full border px-3 py-1.5 font-medium ${
              tab.active
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {reviews.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <MessageSquareHeart className="h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">No reviews found</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Customer product reviews submitted via the storefront will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((r) => (
            <article
              key={r.id}
              className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-border bg-card p-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground">{r.customerName}</span>
                  <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">
                    {r.rating}/5 ★
                  </span>
                  {r.verifiedPurchase && (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      Verified Buyer
                    </span>
                  )}
                  <span className="rounded bg-muted px-2 py-0.5 text-[11px] uppercase">
                    {r.status}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">Product: /{r.productSlug}</p>
                {r.title && <p className="text-sm font-medium text-foreground">{r.title}</p>}
                <p className="text-sm text-foreground/85">{r.comment}</p>
                {r.images && r.images.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {r.images.map((img, idx) => (
                      <a
                        key={`${r.id}-img-${idx}`}
                        href={img}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative block h-16 w-16 overflow-hidden rounded border border-border bg-muted"
                      >
                        <Image
                          src={img}
                          alt={`Review photo by ${r.customerName}`}
                          fill
                          unoptimized={isUnoptimizedImageSrc(img)}
                          sizes="64px"
                          className="object-cover"
                        />
                      </a>
                    ))}
                  </div>
                )}
              </div>
              <ReviewModerationControls reviewId={r.id} status={r.status} />
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
