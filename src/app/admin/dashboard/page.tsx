import Link from 'next/link'
import {
  AlertTriangle,
  ArrowUpRight,
  ExternalLink,
  IndianRupee,
  Package,
  ShoppingBag,
} from 'lucide-react'
import { getAllProductsForAdmin, getCategories } from '@/server/services/catalog-service'
import { getOrders } from '@/server/services/order-service'
import { getAllReviewsForAdmin } from '@/server/services/review-service'
import { isDbEnabled, isShiprocketEnabled } from '@/config/env'
import { formatPrice } from '@/lib/format'
import { requireAdminSession } from '@/server/auth/admin-auth'
import { PageHeader } from '@/features/admin/components/page-header'
import { SeedButton } from '@/features/admin/components/seed-button'
import { Badge } from '@/components/ui/badge'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  await requireAdminSession()
  const [products, categories, orders, reviews] = await Promise.all([
    getAllProductsForAdmin(),
    getCategories(),
    getOrders(),
    getAllReviewsForAdmin(),
  ])

  const paidOrders = orders.filter((o) => o.paymentStatus === 'paid')
  const revenue = paidOrders.reduce((sum, o) => sum + (o.totalAmount ?? o.subtotal), 0)
  const pendingOrders = orders.filter(
    (o) => o.status === 'pending' || o.status === 'confirmed' || o.status === 'preparing',
  )
  const shippedCount = orders.filter(
    (o) => o.status === 'out-for-delivery' || o.status === 'delivered' || Boolean(o.awbCode),
  ).length
  const pendingReviews = reviews.filter((r) => r.status === 'pending').length
  const stockAlerts = products.filter(
    (p) =>
      p.active !== false &&
      (p.inStock === false ||
        (p.availability === 'in-stock' &&
          typeof p.stockQuantity === 'number' &&
          p.stockQuantity > 0 &&
          p.stockQuantity <= 2)),
  )
  const activeCount = products.filter((p) => p.active !== false).length
  const archivedCount = products.length - activeCount

  const stats = [
    {
      label: `Paid Revenue (${paidOrders.length} orders)`,
      value: formatPrice(revenue),
      icon: IndianRupee,
      href: '/admin/dashboard/orders',
    },
    {
      label: 'Orders Needing Action',
      value: pendingOrders.length,
      icon: ShoppingBag,
      href: '/admin/dashboard/orders',
    },
    {
      label: `Catalog (${archivedCount ? `${archivedCount} archived` : `${categories.length} collections`})`,
      value: activeCount,
      icon: Package,
      href: '/admin/dashboard/products',
    },
    {
      label: 'Stock Alerts',
      value: stockAlerts.length,
      icon: AlertTriangle,
      href: '/admin/dashboard/products',
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Store operations, revenue, inventory alerts, and quick publishing tools."
        action={
          <Link
            href="/"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-foreground"
          >
            View Live Storefront
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        }
      />

      {!isDbEnabled() && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm text-foreground">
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
            <p className="mt-4 text-2xl font-semibold text-foreground sm:text-3xl">{s.value}</p>
            <p className="text-sm text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-card p-4 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Payment Split
          </p>
          <p className="mt-1 font-semibold text-foreground">
            {paidOrders.length} Paid · {orders.length - paidOrders.length} Pending / Other
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Shipping Concierge
          </p>
          <p className="mt-1 font-semibold text-foreground">
            {isShiprocketEnabled() ? 'Shiprocket API Ready' : 'Manual / WhatsApp Tracking'} ·{' '}
            {shippedCount} Dispatched
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Customer Reviews
          </p>
          <p className="mt-1 font-semibold text-foreground">
            {reviews.filter((r) => r.status === 'approved').length} Live · {pendingReviews} Pending Moderation
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Recent Orders</h2>
            <Link href="/admin/dashboard/orders" className="text-xs font-medium text-primary hover:underline">
              Manage all →
            </Link>
          </div>
          {orders.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No orders placed yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border text-sm">
              {orders.slice(0, 5).map((o) => (
                <li key={o.orderNumber} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      #{o.orderNumber} · {o.customer.name || o.customer.phone}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {o.items.length} item(s) · {o.status}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant={o.paymentStatus === 'paid' ? 'secondary' : 'outline'} className="text-[10px] uppercase">
                      {o.paymentStatus ?? 'pending'}
                    </Badge>
                    <span className="font-medium tabular-nums">
                      {formatPrice(o.totalAmount ?? o.subtotal)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Inventory Alerts</h2>
            <Link href="/admin/dashboard/products" className="text-xs font-medium text-primary hover:underline">
              Open catalog →
            </Link>
          </div>
          {stockAlerts.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              All active products are currently in stock.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border text-sm">
              {stockAlerts.slice(0, 5).map((p) => (
                <li key={p.slug} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="truncate font-medium text-foreground">{p.name}</span>
                  <Badge variant="outline" className="shrink-0 text-[11px]">
                    {p.inStock === false ? 'Out of stock' : `Low stock (${p.stockQuantity})`}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Quick actions</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/admin/dashboard/products"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Manage Products
          </Link>
          <Link
            href="/admin/dashboard/categories"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Manage Categories
          </Link>
          <Link
            href="/admin/dashboard/orders"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            View Orders ({shippedCount} dispatched)
          </Link>
          <Link
            href="/admin/dashboard/reviews"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Moderate Reviews{pendingReviews > 0 ? ` (${pendingReviews} pending)` : ''}
          </Link>
          <Link
            href="/admin/dashboard/content"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Edit Site Content
          </Link>
          <Link
            href="/admin/dashboard/settings"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Store Settings
          </Link>
          {isDbEnabled() && <SeedButton />}
        </div>
      </div>
    </div>
  )
}
