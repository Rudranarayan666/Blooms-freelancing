import { Suspense } from 'react'
import { AdminReviewsView } from '@/frontend/features/admin/components/admin-views'

export default function ReviewsAdminPage() {
  return (
    <Suspense fallback={null}>
      <AdminReviewsView />
    </Suspense>
  )
}
