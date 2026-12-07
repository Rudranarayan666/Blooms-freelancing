import { Pencil, TicketPercent } from 'lucide-react'
import { requireAdminSession } from '@/backend/auth/admin-auth'
import { getAllCouponsAdmin } from '@/backend/admin/admin-operations-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { CouponForm, CouponToggleSwitch } from '@/frontend/features/admin/components/coupon-form'
import { DeleteButton } from '@/frontend/features/admin/components/delete-button'
import { deleteCouponAction } from '../actions'

export const dynamic = 'force-dynamic'

export default async function CouponsAdminPage() {
  await requireAdminSession()
  const coupons = await getAllCouponsAdmin()

  return (
    <div className="space-y-6">
      <PageHeader
        title="Discount Coupons"
        description="Manage server-validated promotional coupon codes, limits, and active status."
        action={<CouponForm />}
      />

      {coupons.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <TicketPercent className="h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">No coupons configured</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Create percentage or flat INR discount codes for checkout.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Code</th>
                  <th className="px-4 py-3 font-medium">Discount</th>
                  <th className="px-4 py-3 font-medium">Rules</th>
                  <th className="px-4 py-3 font-medium">Usage</th>
                  <th className="px-4 py-3 font-medium">Active</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {coupons.map((c) => (
                  <tr key={c.code} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-foreground">{c.code}</p>
                      <p className="text-xs text-muted-foreground">{c.description}</p>
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-foreground">
                      {c.discountType === 'percent'
                        ? `${c.discountValue}%`
                        : `₹${c.discountValue}`}
                      {c.maxDiscountAmount ? ` (cap ₹${c.maxDiscountAmount})` : ''}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      <p>Min order: ₹{c.minOrderAmount}</p>
                      <p>Per user: {c.perCustomerLimit}</p>
                      {c.expiresAt && <p>Expires: {c.expiresAt.slice(0, 10)}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {c.usedCount} / {c.usageLimit ?? '∞'}
                    </td>
                    <td className="px-4 py-3">
                      <CouponToggleSwitch code={c.code} active={c.active} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <CouponForm
                          coupon={c}
                          trigger={
                            <button
                              type="button"
                              aria-label={`Edit ${c.code}`}
                              className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-primary"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          }
                        />
                        <DeleteButton
                          label={c.code}
                          onDelete={deleteCouponAction.bind(null, c.code)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
