import Link from 'next/link'
import {
  AlertTriangle,
  ArrowUpRight,
  CreditCard,
  Flame,
  IndianRupee,
  MapPin,
  MessageSquareHeart,
  Package,
  Percent,
  ShoppingBag,
  TrendingUp,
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
  const session = await requireAdminSession()
  const includeMargin = session.adminRole !== 'staff'
  const stats = await getAdminDashboardAnalytics(includeMargin)

  const cards = [
    {
      label: 'Paid Revenue (Total)',
      value: formatPrice(stats.paidRevenue),
      sub: `7d: ${formatPrice(stats.last7DaysRevenue)} (${stats.last7DaysOrders}) · 30d: ${formatPrice(stats.last30DaysRevenue)}`,
      icon: IndianRupee,
      href: '/admin/dashboard/payments',
    },
    {
      label: 'Orders',
      value: String(stats.totalOrders),
      sub: `${stats.paidOrdersCount} paid · ${stats.pendingOrdersCount} pending · ${stats.cancellationRatePercent}% cancel/refund`,
      icon: ShoppingBag,
      href: '/admin/dashboard/orders',
    },
    {
      label: 'Avg Order Value',
      value: formatPrice(stats.averageOrderValue),
      sub: `${stats.totalProducts} live products · ${stats.trendingCount} trending`,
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
    includeMargin && stats.costMarginSummary
      ? {
          label: 'Catalog Gross Margin',
          value:
            stats.costMarginSummary.productsWithCost > 0
              ? `${stats.costMarginSummary.avgMarginPercent}%`
              : 'Not Set',
          sub: `${stats.costMarginSummary.productsWithCost}/${stats.totalProducts} SKUs have internal cost`,
          icon: Percent,
          href: '/admin/dashboard/products',
        }
      : {
          label: 'Best Sellers',
          value: String(stats.bestSellerCount),
          sub: `${stats.totalProducts} active catalog SKUs`,
          icon: Package,
          href: '/admin/dashboard/products',
        },
  ]

  const maxDailyRevenue = Math.max(1, ...stats.dailyRevenueTrend.map((d) => d.revenue))
  const totalStatusOrders = Math.max(
    1,
    Object.values(stats.statusBreakdown).reduce((s, v) => s + v, 0),
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations & Business Analytics"
        description={`Signed in as ${session.adminId} (${session.adminRole}) · Live revenue trends, product velocity, category performance, and dispatch queue.`}
      />

      {!isDbEnabled() && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm text-foreground">
          <p className="font-medium">Preview mode — MongoDB not connected</p>
          <p className="mt-1 text-muted-foreground">
            Set <code className="rounded bg-muted px-1">MONGODB_URI</code> to enable live orders,
            payments, inventory, and analytics.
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
            <p className="mt-4 text-2xl font-semibold text-foreground tabular-nums">{c.value}</p>
            <p className="text-sm font-medium text-foreground">{c.label}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{c.sub}</p>
          </div>
        ))}
      </div>

      {/* 14-Day Revenue & Order Volume Trend + Breakdown */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-border bg-card p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <TrendingUp className="h-4 w-4 text-plum" aria-hidden />
                14-Day Paid Revenue &amp; Order Trend
              </h2>
              <p className="text-xs text-muted-foreground">
                Daily captured order revenue across IST calendar days.
              </p>
            </div>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              Peak day: {formatPrice(Math.max(0, ...stats.dailyRevenueTrend.map((d) => d.revenue)))}
            </span>
          </div>

          <div className="mt-5 flex h-44 items-end gap-1.5 border-b border-border pb-2">
            {stats.dailyRevenueTrend.map((pt) => {
              const heightPct =
                pt.revenue > 0 ? Math.max(8, Math.round((pt.revenue / maxDailyRevenue) * 100)) : 4
              return (
                <div
                  key={pt.date}
                  title={`${pt.label}: ${formatPrice(pt.revenue)} (${pt.orders} orders)`}
                  className="group flex flex-1 flex-col items-center justify-end gap-1.5 h-full"
                >
                  <div className="flex w-full flex-1 items-end justify-center">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full max-w-[26px] rounded-t transition-colors ${
                        pt.revenue > 0
                          ? 'bg-plum group-hover:bg-sale'
                          : pt.orders > 0
                            ? 'bg-amber-400/70'
                            : 'bg-muted'
                      }`}
                    />
                  </div>
                  <span className="hidden text-[10px] text-muted-foreground sm:block">
                    {pt.label.split(' ')[0]}
                  </span>
                </div>
              )
            })}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
            <span>{stats.dailyRevenueTrend[0]?.label}</span>
            <span>Hover bars for daily INR total &amp; order count</span>
            <span>{stats.dailyRevenueTrend[stats.dailyRevenueTrend.length - 1]?.label}</span>
          </div>
        </section>

        <section className="space-y-4 rounded-lg border border-border bg-card p-5 lg:col-span-5">
          <h2 className="text-sm font-semibold text-foreground">Channels, Zones &amp; Order Funnel</h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="text-muted-foreground">Razorpay vs WhatsApp</p>
              <p className="mt-1 font-semibold text-foreground tabular-nums">
                {stats.paymentBreakdown.razorpayOrders} Razorpay · {stats.paymentBreakdown.whatsappOrders} Prepaid WA
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Pending recovery: {formatPrice(stats.paymentBreakdown.pendingRevenue)}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="flex items-center gap-1 text-muted-foreground">
                <MapPin className="h-3 w-3 text-plum" aria-hidden />
                Delivery Coverage Split
              </p>
              <p className="mt-1 font-semibold text-foreground tabular-nums">
                {stats.zoneBreakdown.localOrders} Mumbai/Thane · {stats.zoneBreakdown.panIndiaOrders} Pan-India
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Coupons: {stats.couponStats.activeCount} active · {stats.couponStats.totalRedemptions} uses
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Order Status Distribution</p>
            {Object.keys(stats.statusBreakdown).length === 0 ? (
              <p className="text-xs text-muted-foreground">No orders placed yet.</p>
            ) : (
              Object.entries(stats.statusBreakdown)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 6)
                .map(([status, count]) => {
                  const pct = Math.round((count / totalStatusOrders) * 100)
                  return (
                    <div key={status} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="capitalize text-foreground">{status.replace(/-/g, ' ')}</span>
                        <span className="font-medium text-muted-foreground tabular-nums">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-plum" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })
            )}
          </div>
        </section>
      </div>

      {/* Top Selling Products & Category Performance */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Flame className="h-4 w-4 text-sale" aria-hidden />
              Top &amp; Fast-Selling Products
            </h2>
            <Link href="/admin/dashboard/products" className="text-xs text-primary hover:underline">
              Manage catalog
            </Link>
          </div>
          {stats.topProducts.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Sales rankings populate automatically once orders are placed.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-border text-sm">
              {stats.topProducts.map((item) => (
                <li key={item.slug} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/product/${item.slug}`}
                        target="_blank"
                        className="truncate font-medium text-foreground hover:text-sale hover:underline"
                      >
                        {item.name}
                      </Link>
                      {item.isFastSelling && (
                        <span className="shrink-0 rounded-full bg-sale/10 px-2 py-0.5 text-[10px] font-semibold text-sale">
                          Trending
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{item.unitsSold} units ordered</p>
                  </div>
                  <span className="shrink-0 font-semibold text-foreground tabular-nums">
                    {formatPrice(item.revenue)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-foreground">Category Inventory &amp; Sales Mix</h2>
            <Link href="/admin/dashboard/categories" className="text-xs text-primary hover:underline">
              Categories
            </Link>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  <th className="pb-2 font-medium">Category</th>
                  <th className="pb-2 text-right font-medium">SKUs (In Stock)</th>
                  <th className="pb-2 text-right font-medium">Units Sold</th>
                  <th className="pb-2 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {stats.categoryBreakdown.slice(0, 9).map((c) => (
                  <tr key={c.slug}>
                    <td className="py-2 font-medium text-foreground">{c.name}</td>
                    <td className="py-2 text-right text-muted-foreground tabular-nums">
                      {c.productCount} ({c.inStockCount})
                    </td>
                    <td className="py-2 text-right text-muted-foreground tabular-nums">{c.unitsSold}</td>
                    <td className="py-2 text-right font-semibold text-foreground tabular-nums">
                      {formatPrice(c.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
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
          <Link
            href="/admin/dashboard/products"
            className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            Add / Edit Products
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
