'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useSearchParams } from 'next/navigation'
import {
  AlertTriangle,
  ArrowUpRight,
  CreditCard,
  Flame,
  Gift,
  IndianRupee,
  Loader2,
  MapPin,
  MessageSquareHeart,
  Package,
  Pencil,
  Percent,
  RefreshCw,
  ShoppingBag,
  TicketPercent,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/frontend/lib/api-client'
import {
  deleteCouponAction,
  deleteHamperConfigAction,
  triggerStorefrontRebuild,
} from '@/frontend/lib/admin-api'
import { formatPrice, isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { SeedButton } from '@/frontend/features/admin/components/seed-button'
import { ReconcilePaymentsButton } from '@/frontend/features/admin/components/order-ops-controls'
import { ProductForm } from '@/frontend/features/admin/components/product-form'
import { ProductsAdminClient } from '@/frontend/features/admin/components/products-admin-client'
import { CategoryForm } from '@/frontend/features/admin/components/category-form'
import { CategoriesAdminClient } from '@/frontend/features/admin/components/categories-admin-client'
import { ContentForm } from '@/frontend/features/admin/components/content-form'
import { OrdersAdminClient } from '@/frontend/features/admin/components/orders-admin-client'
import { ShipmentOpsControls } from '@/frontend/features/admin/components/shipment-ops-controls'
import { RefundPaymentButton } from '@/frontend/features/admin/components/payment-ops-controls'
import { HamperConfigForm } from '@/frontend/features/admin/components/hamper-config-form'
import { CouponForm, CouponToggleSwitch } from '@/frontend/features/admin/components/coupon-form'
import { DeleteButton } from '@/frontend/features/admin/components/delete-button'
import { CustomerBlockToggle } from '@/frontend/features/admin/components/customer-block-toggle'
import { ReviewModerationControls } from '@/frontend/features/admin/components/review-moderation-controls'
import { SettingsForm } from '@/frontend/features/admin/components/settings-form'
import { AdminUsersPanel } from '@/frontend/features/admin/components/admin-users-panel'
import { InventoryRowEditor } from '@/frontend/features/admin/components/inventory-row-editor'
import type { AdminProduct, Category } from '@/shared/types/catalog'
import type { SiteContent } from '@/shared/types/site'
import type { Order } from '@/shared/types/order'
import type {
  AdminAuditLogRecord as AuditLogEntry,
  AdminDashboardAnalytics,
  AdminRole,
  AdminUserRecord as AdminUserSummary,
  CouponRecord,
  HamperConfig,
  PaymentRecord,
  ReviewRecord,
  ShipmentRecord,
  SiteSettings,
} from '@/shared/types/commerce'

function useAdminData<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [loadedPath, setLoadedPath] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const res = await apiFetch(path)
      const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null
      if (!res.ok || !json) {
        setError(json?.error || `Failed to load admin data (${res.status})`)
        return
      }
      setError(null)
      setData(json)
    } catch {
      setError('Unable to reach the admin backend right now.')
    } finally {
      setLoadedPath(path)
      setLoading(false)
    }
  }, [path])

  useEffect(() => {
    let cancelled = false
    const init = async () => {
      await Promise.resolve()
      if (!cancelled) await reload()
    }
    void init()
    const onRefresh = () => void reload()
    window.addEventListener('bb-admin-refresh', onRefresh)
    return () => {
      cancelled = true
      window.removeEventListener('bb-admin-refresh', onRefresh)
    }
  }, [reload])

  return { data, loading: loading || loadedPath !== path, error, reload }
}

function AdminLoadingBox() {
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center rounded-lg border border-border bg-card p-8">
      <Loader2 className="h-6 w-6 animate-spin text-plum" aria-hidden />
      <p className="mt-2.5 text-sm text-muted-foreground">Loading live studio data...</p>
    </div>
  )
}

function AdminErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-destructive/30 bg-destructive/5 p-8 text-center">
      <p className="text-sm font-medium text-destructive">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 rounded-md border border-border bg-white px-4 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
      >
        Retry
      </button>
    </div>
  )
}

function RebuildStorefrontButton() {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          const res = await triggerStorefrontRebuild()
          if (res.ok) toast.success(res.message)
          else toast.error(res.message)
        } finally {
          setBusy(false)
        }
      }}
      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-white px-3 py-2 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
    >
      <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
      Publish Static Storefront
    </button>
  )
}

export function AdminDashboardHomeView() {
  const { data, loading, error, reload } = useAdminData<{
    session: { adminId: string; adminRole: AdminRole }
    dbEnabled: boolean
    stats: AdminDashboardAnalytics
    authAlerts: { spikes24h: number; failures1h: number; lockedPhones24h: number; latestSpikeReason?: string }
  }>('/api/admin/dashboard')

  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load dashboard.'} onRetry={reload} />

  const { session, dbEnabled, stats, authAlerts } = data
  const includeMargin = session.adminRole !== 'staff'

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
      href: '/admin/dashboard/orders',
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
        action={<RebuildStorefrontButton />}
      />

      {!dbEnabled && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm text-foreground">
          <p className="font-medium">Preview mode — MongoDB not connected</p>
          <p className="mt-1 text-muted-foreground">
            Set <code className="rounded bg-muted px-1">MONGODB_URI</code> on Render to enable live orders,
            payments, inventory, and analytics.
          </p>
        </div>
      )}

      {(authAlerts.spikes24h > 0 || authAlerts.failures1h >= 10 || authAlerts.lockedPhones24h > 0) && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-700" aria-hidden />
            Auth Security Alert Summary (Last 24h)
          </p>
          <p className="mt-1 text-xs text-amber-900">
            Spikes detected: <strong>{authAlerts.spikes24h}</strong> · Failed/rate-limited auths (1h):{' '}
            <strong>{authAlerts.failures1h}</strong> · OTP lockouts (24h):{' '}
            <strong>{authAlerts.lockedPhones24h}</strong>
            {authAlerts.latestSpikeReason ? ` · Latest: ${authAlerts.latestSpikeReason}` : ''}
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
                  className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5"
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
          {dbEnabled && <ReconcilePaymentsButton />}
          {dbEnabled && <SeedButton />}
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

export function AdminProductsView() {
  const { data, loading, error, reload } = useAdminData<{
    products: AdminProduct[]
    categories: Category[]
    canManageCost: boolean
  }>('/api/admin/products')

  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load products.'} onRetry={reload} />

  return (
    <div>
      <PageHeader
        title="Manage Products"
        description="Full inventory, pricing, discount, image order, visibility, variants, tags, and catalog controls."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <RebuildStorefrontButton />
            <ProductForm categories={data.categories} canManageCost={data.canManageCost} />
          </div>
        }
      />

      <ProductsAdminClient
        products={data.products}
        categories={data.categories}
        canManageCost={data.canManageCost}
      />

      <p className="mt-4 text-xs text-muted-foreground">
        Changes save to MongoDB via Render and trigger a debounced static storefront rebuild when configured.
      </p>
    </div>
  )
}

export function AdminCategoriesView() {
  const { data, loading, error, reload } = useAdminData<{
    categories: Category[]
    countsBySlug: Record<string, number>
  }>('/api/admin/categories')

  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load categories.'} onRetry={reload} />

  return (
    <div>
      <PageHeader
        title="Manage Categories"
        description="Rename, reorder with arrows, upload thumbnails, add, or remove collections across the store."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <RebuildStorefrontButton />
            <CategoryForm />
          </div>
        }
      />
      <CategoriesAdminClient categories={data.categories} countsBySlug={data.countsBySlug} />
    </div>
  )
}

export function AdminContentView() {
  const { data, loading, error, reload } = useAdminData<{ content: SiteContent }>('/api/admin/content')
  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load site content.'} onRetry={reload} />

  return (
    <div>
      <PageHeader
        title="Edit Homepage & About Text"
        description="Update the copy shown on your homepage and About page."
        action={<RebuildStorefrontButton />}
      />
      <ContentForm content={data.content} />
    </div>
  )
}

export function AdminOrdersView() {
  const { data, loading, error, reload } = useAdminData<{
    orders: Order[]
    dbOn: boolean
    shiprocketOn: boolean
    canCollectBalance: boolean
  }>('/api/admin/orders')
  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load orders.'} onRetry={reload} />

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Search orders, approve dispatches, print packing slips, verify prepaid payments, record direct balance receipts, and update courier tracking."
      />
      <OrdersAdminClient
        orders={data.orders}
        dbOn={data.dbOn}
        shiprocketOn={data.shiprocketOn}
        canCollectBalance={data.canCollectBalance}
      />
    </div>
  )
}

export function AdminInventoryView() {
  const { data, loading, error, reload } = useAdminData<{
    products: AdminProduct[]
    canManageCost?: boolean
  }>('/api/admin/products')
  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load inventory.'} onRetry={reload} />

  const canManageCost = data.canManageCost !== false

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
              {data.products.map((product) => (
                <InventoryRowEditor
                  key={`${product.slug}-${product.price}-${product.originalPrice ?? ''}-${product.stockQuantity ?? 0}-${product.lowStockThreshold ?? 3}-${product.trackInventory ? 1 : 0}-${product.inStock === false ? 0 : 1}`}
                  product={product}
                  canManageCost={canManageCost}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

export function AdminShipmentsView() {
  const { data, loading, error, reload } = useAdminData<{
    orders: Order[]
    shipments: ShipmentRecord[]
  }>('/api/admin/shipments')
  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load shipments.'} onRetry={reload} />

  const shipmentByOrder = new Map(data.shipments.map((s) => [s.orderNumber, s]))
  const dispatchCandidates = data.orders.filter(
    (o) =>
      o.status !== 'cancelled' &&
      o.status !== 'refunded' &&
      (o.paymentStatus === 'paid' || o.paymentMethod === 'prepaid-whatsapp'),
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shipments & Dispatch Control"
        description="Approve orders manually before creating Shiprocket shipments, assigning AWBs, or syncing tracking."
      />
      {dispatchCandidates.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <Truck className="h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">No orders ready for dispatch</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Destination</th>
                  <th className="px-4 py-3 font-medium">AWB &amp; Courier</th>
                  <th className="px-4 py-3 font-medium">Shipment State</th>
                  <th className="px-4 py-3 font-medium">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {dispatchCandidates.map((o) => {
                  const ship = shipmentByOrder.get(o.orderNumber)
                  const awbCode = ship?.awbCode || o.awbCode
                  const courierName = ship?.courierName || o.courierName
                  const status = ship?.status || o.shipmentStatus || 'not-created'
                  return (
                    <tr key={o.orderNumber} className="align-top hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">#{o.orderNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          {o.customer.name} · {o.shippingZone ?? 'pan-india'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <p>{o.customer.city}</p>
                        <p>{o.customer.pincode}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {awbCode ? (
                          <div>
                            <p className="font-mono font-medium text-foreground">{awbCode}</p>
                            <p className="text-muted-foreground">{courierName || 'Assigned'}</p>
                            {ship?.labelUrl && (
                              <a
                                href={ship.labelUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-primary hover:underline"
                              >
                                Download Label
                              </a>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">No AWB yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="rounded bg-muted px-2 py-0.5 font-medium">{status}</span>
                        {ship?.lastError && (
                          <p className="mt-1 max-w-[200px] text-[11px] text-destructive">{ship.lastError}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <ShipmentOpsControls
                          orderNumber={o.orderNumber}
                          dispatchApproved={Boolean(o.dispatchApproved)}
                          awbCode={awbCode}
                          shipmentStatus={status}
                          canApproveDispatch={
                            o.paymentStatus === 'paid' &&
                            (o.outstandingBalance ?? 0) <= 0 &&
                            o.status !== 'cancelled' &&
                            o.status !== 'refunded'
                          }
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

export function AdminPaymentsView() {
  const { data, loading, error, reload } = useAdminData<{ payments: PaymentRecord[] }>('/api/admin/payments')
  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load payments.'} onRetry={reload} />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Reconciliation"
        description="Razorpay transaction ledger, payment statuses, reconciliation, and refunds."
        action={<ReconcilePaymentsButton />}
      />
      {data.payments.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <CreditCard className="h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">No Razorpay payment records yet</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Order</th>
                  <th className="px-4 py-3 font-medium">Razorpay IDs</th>
                  <th className="px-4 py-3 font-medium">Method</th>
                  <th className="px-4 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.payments.map((p) => {
                  const maxRefundable = Math.max(0, p.amount - p.refundedAmount)
                  const refundable =
                    ['captured', 'partially-refunded'].includes(p.status) && maxRefundable > 0
                  return (
                    <tr key={p.razorpayOrderId} className="align-top hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">#{p.orderNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(p.createdAt).toLocaleString('en-IN')}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        <p>{p.razorpayOrderId}</p>
                        {p.razorpayPaymentId && <p className="text-foreground">{p.razorpayPaymentId}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs uppercase text-muted-foreground">{p.method || '—'}</td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-semibold text-foreground">{formatPrice(p.amount)}</p>
                        {p.refundedAmount > 0 && (
                          <p className="text-amber-700">Refunded: {formatPrice(p.refundedAmount)}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="rounded bg-muted px-2 py-0.5 font-medium">{p.status}</span>
                        {p.failureReason && (
                          <p className="mt-1 max-w-[200px] text-[11px] text-destructive">{p.failureReason}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <RefundPaymentButton
                          orderNumber={p.orderNumber}
                          maxRefundableInr={maxRefundable}
                          disabled={!refundable}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

export function AdminHampersView() {
  const { data, loading, error, reload } = useAdminData<{
    configs: HamperConfig[]
    products: AdminProduct[]
  }>('/api/admin/hampers')
  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load hamper configs.'} onRetry={reload} />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Custom Hamper Engine"
        description="Manage curated hamper configurations, allowed bases/add-ons, packaging fees, and bundle discounts."
        action={<HamperConfigForm products={data.products} />}
      />
      {data.configs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No hamper configurations in database yet.
        </div>
      ) : (
        <ul className="space-y-3">
          {data.configs.map((cfg) => (
            <li
              key={cfg.slug}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-4"
            >
              <div className="flex items-start gap-3">
                <Gift className="mt-0.5 h-5 w-5 text-primary" />
                <div>
                  <p className="font-medium text-foreground">
                    {cfg.title}{' '}
                    <span className="ml-2 rounded bg-muted px-2 py-0.5 text-xs">
                      {cfg.active ? 'Active' : 'Inactive'}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    /{cfg.slug} · Max add-ons: {cfg.maxAddons} · Packaging fee: ₹{cfg.basePackagingFee} · Discount:{' '}
                    {cfg.discountPercent}%
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <HamperConfigForm
                  config={cfg}
                  products={data.products}
                  trigger={
                    <button
                      type="button"
                      aria-label={`Edit ${cfg.title}`}
                      className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-primary"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  }
                />
                <DeleteButton label={cfg.title} onDelete={deleteHamperConfigAction.bind(null, cfg.slug)} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function AdminCouponsView() {
  const { data, loading, error, reload } = useAdminData<{ coupons: CouponRecord[] }>('/api/admin/coupons')
  const [nowTs] = useState(() => Date.now())
  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load coupons.'} onRetry={reload} />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Discount Coupons"
        description="Manage server-validated promotional coupon codes, limits, and active status."
        action={<CouponForm />}
      />
      {data.coupons.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <TicketPercent className="h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">No coupons configured</p>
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
                {data.coupons.map((c) => (
                  <tr key={c.code} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-foreground">{c.code}</p>
                      <p className="text-xs text-muted-foreground">{c.description}</p>
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-foreground">
                      {c.discountType === 'percent' ? `${c.discountValue}%` : `₹${c.discountValue}`}
                      {c.maxDiscountAmount ? ` (cap ₹${c.maxDiscountAmount})` : ''}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      <p>Min order: ₹{c.minOrderAmount}</p>
                      <p>Per user: {c.perCustomerLimit}</p>
                      {c.expiresAt && (
                        <p className={new Date(c.expiresAt).getTime() < nowTs ? 'font-medium text-destructive' : undefined}>
                          {new Date(c.expiresAt).getTime() < nowTs ? 'Expired ' : 'Expires '}
                          {new Date(c.expiresAt).toLocaleDateString('en-IN')}
                        </p>
                      )}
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
                        <DeleteButton label={c.code} onDelete={deleteCouponAction.bind(null, c.code)} />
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

export function AdminCustomersView() {
  const { data, loading, error, reload } = useAdminData<{
    customers: Array<{
      uid: string
      name: string
      phone: string
      email: string
      orderCount: number
      addressCount: number
      totalSpent: number
      isBlocked: boolean
    }>
    engagement: {
      subscribers: Array<{ id: string; contact: string; channel: string; status: string }>
      inquiries: Array<{ id: string; name: string; phone: string; message: string }>
    }
  }>('/api/admin/customers')
  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load customers.'} onRetry={reload} />

  const { customers, engagement } = data
  return (
    <div className="space-y-8">
      <PageHeader
        title="Customers & Subscribers"
        description="View verified phone customers, order spend, newsletter opt-ins, and contact inquiries."
      />
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Registered Customers ({customers.length})</h2>
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Phone / Email</th>
                  <th className="px-4 py-3 font-medium">Orders</th>
                  <th className="px-4 py-3 font-medium">Paid Spend</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {customers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      No verified customer profiles yet.
                    </td>
                  </tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c.uid} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">{c.name}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">{c.uid}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <p className="text-foreground">{c.phone}</p>
                        <p>{c.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {c.orderCount} orders · {c.addressCount} addresses
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">{formatPrice(c.totalSpent)}</td>
                      <td className="px-4 py-3">
                        <CustomerBlockToggle uid={c.uid} blocked={c.isBlocked} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-card p-5">
          <h2 className="text-sm font-semibold text-foreground">
            Newsletter Subscribers ({engagement.subscribers.length})
          </h2>
          {engagement.subscribers.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">No newsletter subscribers yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border text-xs">
              {engagement.subscribers.slice(0, 20).map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2">
                  <span className="font-medium text-foreground">{s.contact}</span>
                  <span className="rounded bg-muted px-2 py-0.5 uppercase">
                    {s.channel} · {s.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-lg border border-border bg-card p-5">
          <h2 className="text-sm font-semibold text-foreground">
            Recent Contact Inquiries ({engagement.inquiries.length})
          </h2>
          {engagement.inquiries.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">No logged inquiries yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border text-xs">
              {engagement.inquiries.slice(0, 15).map((q) => (
                <li key={q.id} className="py-2.5">
                  <p className="font-medium text-foreground">
                    {q.name} ({q.phone})
                  </p>
                  <p className="mt-0.5 text-muted-foreground">{q.message}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

export function AdminReviewsView() {
  const searchParams = useSearchParams()
  const status = searchParams.get('status') || ''
  const path = status ? `/api/admin/reviews?status=${encodeURIComponent(status)}` : '/api/admin/reviews'
  const { data, loading, error, reload } = useAdminData<{ reviews: ReviewRecord[] }>(path)
  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load reviews.'} onRetry={reload} />

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reviews Moderation"
        description="Approve, reject, or remove customer product reviews before they appear publicly."
      />
      <div className="flex flex-wrap gap-2 text-xs">
        {[
          { label: 'All', href: '/admin/dashboard/reviews', active: !status },
          { label: 'Pending', href: '/admin/dashboard/reviews?status=pending', active: status === 'pending' },
          { label: 'Approved', href: '/admin/dashboard/reviews?status=approved', active: status === 'approved' },
          { label: 'Rejected', href: '/admin/dashboard/reviews?status=rejected', active: status === 'rejected' },
        ].map((tab) => (
          <Link
            key={tab.label}
            href={tab.href}
            className={`rounded-full border px-3 py-1.5 font-medium ${
              tab.active
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {data.reviews.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card py-16 text-center">
          <MessageSquareHeart className="h-8 w-8 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">No reviews found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.reviews.map((r) => (
            <article
              key={r.id}
              className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-border bg-card p-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground">{r.customerName}</span>
                  <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">{r.rating}/5 ★</span>
                  <span className="rounded bg-muted px-2 py-0.5 text-[11px] uppercase">{r.status}</span>
                </div>
                <p className="text-xs text-muted-foreground">Product: /{r.productSlug}</p>
                {r.title && <p className="text-sm font-medium text-foreground">{r.title}</p>}
                <p className="text-sm text-foreground/85">{r.comment}</p>
                {r.images && r.images.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {r.images.map((img, idx) => (
                      <a
                        key={`${r.id}-img-${idx}`}
                        href={img}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative block h-16 w-16 overflow-hidden rounded border border-border bg-muted"
                      >
                        <Image
                          src={img}
                          alt={`Review photo by ${r.customerName}`}
                          fill
                          unoptimized={isUnoptimizedImageSrc(img)}
                          sizes="64px"
                          className="object-cover"
                        />
                      </a>
                    ))}
                  </div>
                )}
              </div>
              <ReviewModerationControls reviewId={r.id} status={r.status} />
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

export function AdminSettingsView() {
  const { data, loading, error, reload } = useAdminData<{
    session: { adminId: string; adminRole: AdminRole }
    isOwner: boolean
    isPrivileged: boolean
    settings: SiteSettings
    logs: AuditLogEntry[]
    adminUsers: AdminUserSummary[]
  }>('/api/admin/settings')

  if (loading && !data) return <AdminLoadingBox />
  if (!data) return <AdminErrorBox message={error || 'Unable to load settings.'} onRetry={reload} />

  const { session, isOwner, isPrivileged, settings, logs, adminUsers } = data
  const controlsDirectory = [
    { label: 'Delivery fees, free-delivery limits, service zones', href: '/admin/dashboard/settings#settings-charges' },
    { label: 'Partial advance, minimum advance and balance-at-delivery fee', href: '/admin/dashboard/settings#settings-payments' },
    { label: 'Product prices, MRP and stock levels', href: '/admin/dashboard/inventory' },
    { label: 'Product details, photos, cost price and partial-payment eligibility', href: '/admin/dashboard/products' },
    { label: 'Categories and display order', href: '/admin/dashboard/categories' },
    { label: 'Custom hamper packaging fee and bundle discount', href: '/admin/dashboard/hampers' },
    { label: 'Discount coupons', href: '/admin/dashboard/coupons' },
    { label: 'Homepage text, banners, policies and social links', href: '/admin/dashboard/content' },
    { label: 'Orders, refunds and balance receipts', href: '/admin/dashboard/orders' },
    { label: 'Payments list and reconciliation', href: '/admin/dashboard/payments' },
    { label: 'Shipments, courier tracking and dispatch', href: '/admin/dashboard/shipments' },
    { label: 'Customers, newsletter and inquiries', href: '/admin/dashboard/customers' },
    { label: 'Product reviews moderation', href: '/admin/dashboard/reviews' },
  ]
  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader
        title="Business Settings"
        description={`Signed in as ${session.adminId} (${session.adminRole}). Change charges, payment rules, delivery limits, feature switches, contact details and store availability here.`}
        action={<RebuildStorefrontButton />}
      />

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Everything you can control</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Use this list to find the right page. Your primary admin login has full access to every
          page. Saving a setting updates new checkouts immediately; click Publish Static Storefront
          to refresh pre-built public pages.
        </p>
        <ul className="mt-3 grid gap-x-5 gap-y-1.5 text-xs sm:grid-cols-2">
          {controlsDirectory.map((item) => (
            <li key={item.href} className="flex gap-1.5">
              <span className="text-plum">→</span>
              <Link href={item.href} className="text-foreground underline decoration-border underline-offset-2 hover:text-plum">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {isPrivileged ? (
        <SettingsForm initial={settings} />
      ) : (
        <div className="rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">
          Only Owner or Admin accounts can modify business settings, store availability modes, or feature flags.
        </div>
      )}

      {isOwner && <AdminUsersPanel users={adminUsers} />}

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Admin Audit Log</h2>
        {logs.length === 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">No admin actions recorded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border text-xs">
            {logs.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-foreground">
                  <strong>{l.action}</strong> — {l.summary}
                </span>
                <span className="text-muted-foreground">
                  {new Date(l.createdAt).toLocaleString('en-IN')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
