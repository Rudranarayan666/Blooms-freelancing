import { requireAdminSession } from '@/backend/auth/admin-auth'
import { getAllProductsForAdmin } from '@/backend/catalog/catalog-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { InventoryRowEditor } from '@/frontend/features/admin/components/inventory-row-editor'

export const dynamic = 'force-dynamic'

export default async function InventoryAdminPage() {
  const session = await requireAdminSession()
  const products = await getAllProductsForAdmin(session.adminRole !== 'staff')

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory & Pricing"
        description="Inline stock levels, strict inventory tracking, low-stock thresholds, and pricing controls."
      />

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Product / SKU</th>
                <th className="px-3 py-3 font-medium">Price (₹)</th>
                <th className="px-3 py-3 font-medium">MRP (₹)</th>
                <th className="px-3 py-3 font-medium">Stock Qty</th>
                <th className="px-3 py-3 font-medium">Low Alert</th>
                <th className="px-3 py-3 font-medium">Track Stock</th>
                <th className="px-3 py-3 font-medium">In Stock</th>
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {products.map((product) => (
                <InventoryRowEditor key={product.slug} product={product} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
