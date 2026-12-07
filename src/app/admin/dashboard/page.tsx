import Link from 'next/link'
import {
  AlertTriangle,
  ArrowUpRight,
  CreditCard,
  IndianRupee,
  MessageSquareHeart,
  Package,
  ShoppingBag,
  Truck,
  Users,
} from 'lucide-react'
import { isDbEnabled } from '@/backend/config/env'
import { requireAdminSession } from '@/backend/auth/admin-auth'
import { formatPrice } from '@/frontend/lib/format'
import { getAdminDashboardAnalytics } from '@/backend/admin/admin-operations-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { SeedButton } from '@/frontend/features/admin/components/seed-button'
import { ReconcilePaymentsButton } from '@/frontend/features/admin/components/order-ops-controls'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  await requireAdminSession()
  const stats = await getAdminDashboardAnalytics()

  const cards = [
    {
      label: 'Paid Revenue (Total)',
      value: formatPrice(stats.paidRevenue),
      sub: `30d: ${formatPrice(stats.last30DaysRevenue)}`,
      icon: IndianRupee,
      href: '/admin/dashboard/payments',
    },
    {
      label: 'Orders',
      value: String(stats.totalOrders),
      sub: `${stats.paidOrdersCount} paid · ${stats.pendingOrdersCount} pending`,
      icon: ShoppingBag,
      href: '/admin/dashboard/orders',
    },
    {
      label: 'Avg Order Value',
      value: formatPrice(stats.averageOrderValue),
      sub: `${stats.totalProducts} products · ${stats.totalCategories} categories`,
      icon: CreditCard,
      href: '/admin/dashboard/inventory',
    },
    {
      label: 'Ready / Pending Dispatch',
      value: String(stats.pendingDispatchCount),
      sub: 'Awaiting Shiprocket AWB / delivery',
      icon: Truck,
      href: '/admin/dashboard/shipments',
    },
    {
      label: 'Customers',
      value: String(stats.totalCustomers),
      sub: `${stats.newsletterCount} newsletter subscribers`,
      icon: Users,
      href: '/admin/dashboard/customers',
    },
    {
      label: 'Pending Reviews',
      value: String(stats.pendingReviewsCount),
      sub: 'Awaiting moderation',
      icon: MessageSquareHeart,
      href: '/admin/dashboard/reviews',
    },
    {
      label: 'Low / Out of Stock',
      value: String(stats.lowStockProducts.length),
      sub: 'Requires inventory check',
      icon: AlertTriangle,
      href: '/admin/dashboard/inventory',
    },
    {
      label: 'Best Sellers',
      value: String(stats.bestSellerCount),
      sub: `${stats.totalProducts} active catalog SKUs`,
      icon: Package,
      href: '/admin/dashboard/products',
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Overview"
        description="Live revenue, orders, inventory alerts, dispatch queue, and store health."
      />

      {!isDbEnabled() && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm text-foreground">
          <p className="font-medium">Preview mode — MongoDB not connected</p>
          <p className="mt-1 text-muted-foreground">
            Set <code className="rounded bg-muted px-1">MONGODB_URI</code> to enable live orders,
            payments, inventory, and settings persistence.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-lg border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                <c.icon className="h-5 w-5" aria-hidden />
              </span>
              <Link
                href={c.href}
                className="text-muted-foreground transition-colors hover:text-primary"
                aria-label={`Open ${c.label}`}
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
            <p className="mt-4 text-2xl font-semibold text-foreground">{c.value}</p>
            <p className="text-sm font-medium text-foreground">{c.label}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Quick actions</h2>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Link
            href="/admin/dashboard/orders"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Manage Orders
          </Link>
          <Link
            href="/admin/dashboard/shipments"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Dispatch Queue
          </Link>
          <Link
            href="/admin/dashboard/inventory"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Inventory &amp; Pricing
          </Link>
          {isDbEnabled() && <ReconcilePaymentsButton />}
          {isDbEnabled() && <SeedButton />}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Recent Orders</h2>
            <Link href="/admin/dashboard/orders" className="text-xs text-primary hover:underline">
              View all
            </Link>
          </div>
          {stats.recentOrders.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No orders placed yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-border text-sm">
              {stats.recentOrders.map((o) => (
                <li key={o.orderNumber} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium text-foreground">
                      #{o.orderNumber} · {o.customer.name || 'Customer'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {o.status} · payment: {o.paymentStatus ?? 'pending'}
                    </p>
                  </div>
                  <span className="font-semibold text-foreground">
                    {formatPrice(o.totalAmount ?? o.subtotal)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Low / Out-of-Stock Alerts</h2>
            <Link href="/admin/dashboard/inventory" className="text-xs text-primary hover:underline">
              Manage stock
            </Link>
          </div>
          {stats.lowStockProducts.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">All tracked items have healthy stock.</p>
          ) : (
            <ul className="mt-4 divide-y divide-border text-sm">
              {stats.lowStockProducts.slice(0, 8).map((p) => (
                <li key={p.slug} className="flex items-center justify-between py-2.5">
                  <span className="font-medium text-foreground">{p.name}</span>
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                    {p.inStock === false ? 'Out of stock' : `${p.stockQuantity ?? 0} left`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {stats.recentAuditLogs.length > 0 && (
        <section className="rounded-lg border border-border bg-card p-5">
          <h2 className="text-sm font-semibold text-foreground">Recent Admin Audit Trail</h2>
          <ul className="mt-3 divide-y divide-border text-xs">
            {stats.recentAuditLogs.map((log) => (
              <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-foreground">
                  <strong className="font-medium">{log.action}</strong> — {log.summary}
                </span>
                <span className="text-muted-foreground">
                  {new Date(log.createdAt).toLocaleString('en-IN')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
