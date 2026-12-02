import Link from 'next/link'
import { Package, Tag, ShoppingBag, ArrowUpRight, Sparkles } from 'lucide-react'
import { getProducts, getCategories } from '@/server/services/catalog-service'
import { getOrderCount } from '@/server/services/order-service'
import { isDbEnabled } from '@/config/env'
import { requireAdminSession } from '@/server/auth/admin-auth'
import { PageHeader } from '@/features/admin/components/page-header'
import { SeedButton } from '@/features/admin/components/seed-button'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  await requireAdminSession()
  const [products, categories, orderCount] = await Promise.all([
    getProducts(),
    getCategories(),
    getOrderCount(),
  ])

  const stats = [
    { label: 'Total Products', value: products.length, icon: Package, href: '/admin/dashboard/products' },
    { label: 'Categories', value: categories.length, icon: Tag, href: '/admin/dashboard/categories' },
    { label: 'Orders', value: orderCount, icon: ShoppingBag, href: '/admin/dashboard/orders' },
    {
      label: 'Best Sellers',
      value: products.filter((p) => p.bestSeller).length,
      icon: Sparkles,
      href: '/admin/dashboard/products',
    },
  ]

  return (
    <div>
      <PageHeader title="Dashboard" description="A quick overview of your store content." />

      {!isDbEnabled() && (
        <div className="mb-6 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm text-foreground">
          <p className="font-medium">Preview mode — MongoDB not connected</p>
          <p className="mt-1 text-muted-foreground">
            Set <code className="rounded bg-muted px-1">MONGODB_URI</code> to enable saving products,
            categories, content, and live orders. The store previews with seed data until then.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                <s.icon className="h-5 w-5" aria-hidden />
              </span>
              <Link
                href={s.href}
                className="text-muted-foreground transition-colors hover:text-primary"
                aria-label={`Go to ${s.label}`}
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
            <p className="mt-4 text-3xl font-semibold text-foreground">{s.value}</p>
            <p className="text-sm text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Quick actions</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/admin/dashboard/products"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Manage Products
          </Link>
          <Link
            href="/admin/dashboard/orders"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            View Orders
          </Link>
          <Link
            href="/admin/dashboard/content"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Edit Site Content
          </Link>
          {isDbEnabled() && <SeedButton />}
        </div>
      </div>
    </div>
  )
}
