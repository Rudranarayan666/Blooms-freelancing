import { requireAdminSession } from '@/backend/auth/admin-auth'
import {
  getAdminCustomersList,
  getAdminEngagementFeed,
} from '@/backend/admin/admin-operations-service'
import { formatPrice } from '@/frontend/lib/format'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { CustomerBlockToggle } from '@/frontend/features/admin/components/customer-block-toggle'

export const dynamic = 'force-dynamic'

export default async function CustomersAdminPage() {
  await requireAdminSession()
  const [customers, engagement] = await Promise.all([
    getAdminCustomersList(100),
    getAdminEngagementFeed(),
  ])

  return (
    <div className="space-y-8">
      <PageHeader
        title="Customers & Subscribers"
        description="View verified phone customers, order spend, newsletter opt-ins, and contact inquiries."
      />

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">
          Registered Customers ({customers.length})
        </h2>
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
                      <td className="px-4 py-3 font-medium text-foreground">
                        {formatPrice(c.totalSpent)}
                      </td>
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
