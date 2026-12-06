import Image from 'next/image'
import { Pencil } from 'lucide-react'
import { getProducts, getCategories } from '@/server/services/catalog-service'
import { formatPrice, getDiscountInfo } from '@/lib/format'
import { PageHeader } from '@/features/admin/components/page-header'
import { Badge } from '@/components/ui/badge'
import { ProductForm } from '@/features/admin/components/product-form'
import { DeleteButton } from '@/features/admin/components/delete-button'
import { deleteProduct } from '../actions'
import { requireAdminSession } from '@/server/auth/admin-auth'

export const dynamic = 'force-dynamic'

export default async function ProductsAdminPage() {
  await requireAdminSession()
  const [products, categories] = await Promise.all([getProducts(), getCategories()])

  return (
    <div>
      <PageHeader
        title="Manage Products"
        description="Add, edit, or remove the bouquets and gifts shown on the store."
        action={<ProductForm categories={categories} />}
      />

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Price</th>
                <th className="px-4 py-3 font-medium">Availability</th>
                <th className="px-4 py-3 font-medium">Categories</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {products.map((p) => {
                const { hasDiscount, percent } = getDiscountInfo(p.price, p.originalPrice)
                return (
                <tr key={p.slug} className="transition-colors hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-md border border-border">
                        <Image
                          src={p.images[0] || '/placeholder.svg'}
                          alt=""
                          fill
                          className="object-cover"
                          sizes="44px"
                        />
                      </span>
                      <span className="font-medium text-foreground">{p.name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-foreground">
                    <div className="flex flex-col">
                      <span className="font-medium">{formatPrice(p.price)}</span>
                      {hasDiscount && (
                        <span className="text-[11px] text-muted-foreground">
                          <span className="line-through">{formatPrice(p.originalPrice!)}</span> ·{' '}
                          <span className="font-semibold text-primary">{percent}% OFF</span>
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <Badge variant={p.inStock === false ? 'outline' : 'secondary'}>
                        {p.inStock === false
                          ? 'Out of stock'
                          : p.availability === 'in-stock'
                            ? 'In stock'
                            : 'Made to order'}
                      </Badge>
                      {typeof p.stockQuantity === 'number' && p.stockQuantity > 0 && (
                        <span className="text-[11px] text-muted-foreground">
                          Qty: {p.stockQuantity}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{p.categories.join(', ')}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <ProductForm
                        product={p}
                        categories={categories}
                        trigger={
                          <button
                            type="button"
                            aria-label={`Edit ${p.name}`}
                            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        }
                      />
                      <DeleteButton label={p.name} onDelete={deleteProduct.bind(null, p.slug)} />
                    </div>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        Changes save to MongoDB when connected. In preview, the catalogue is read-only seed data.
      </p>
    </div>
  )
}
