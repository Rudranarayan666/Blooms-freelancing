import { isDbEnabled } from '@/config/env'
import { requireAdminSession } from '@/server/auth/admin-auth'
import { getAllReviewsForAdmin } from '@/server/services/review-service'
import { PageHeader } from '@/features/admin/components/page-header'
import { ReviewsAdminClient } from '@/features/admin/components/reviews-admin-client'

export const dynamic = 'force-dynamic'

export default async function ReviewsAdminPage() {
  await requireAdminSession()
  const reviews = await getAllReviewsForAdmin()
  const dbOn = isDbEnabled()

  return (
    <div>
      <PageHeader
        title="Customer Reviews"
        description="Moderate verified customer reviews before they publish on product pages."
      />
      <ReviewsAdminClient reviews={reviews} dbOn={dbOn} />
    </div>
  )
}
