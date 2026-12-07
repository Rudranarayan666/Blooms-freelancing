import { getAllProductsForAdmin, getCategories } from '@/backend/catalog/catalog-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { ProductForm } from '@/frontend/features/admin/components/product-form'
import { ProductsAdminClient } from '@/frontend/features/admin/components/products-admin-client'
import { requireAdminSession } from '@/backend/auth/admin-auth'

export const dynamic = 'force-dynamic'

export default async function ProductsAdminPage() {
  await requireAdminSession()
  const [products, categories] = await Promise.all([
    getAllProductsForAdmin(),
    getCategories(),
  ])

  return (
    <div>
      <PageHeader
        title="Manage Products"
        description="Full inventory, pricing, discount, image order, visibility, and catalog controls."
        action={<ProductForm categories={categories} />}
      />

      <ProductsAdminClient products={products} categories={categories} />

      <p className="mt-4 text-xs text-muted-foreground">
        Changes save to MongoDB and immediately revalidate the live storefront.
      </p>
    </div>
  )
}
