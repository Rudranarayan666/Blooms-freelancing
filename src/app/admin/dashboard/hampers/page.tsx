import { Pencil, Gift } from 'lucide-react'
import { requireAdminSession } from '@/backend/auth/admin-auth'
import { getAllHamperConfigsAdmin } from '@/backend/admin/admin-operations-service'
import { getAllProductsForAdmin } from '@/backend/catalog/catalog-service'
import { PageHeader } from '@/frontend/features/admin/components/page-header'
import { HamperConfigForm } from '@/frontend/features/admin/components/hamper-config-form'
import { DeleteButton } from '@/frontend/features/admin/components/delete-button'
import { deleteHamperConfigAction } from '../actions'

export const dynamic = 'force-dynamic'

export default async function HampersAdminPage() {
  await requireAdminSession()
  const [configs, products] = await Promise.all([getAllHamperConfigsAdmin(), getAllProductsForAdmin()])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Custom Hamper Engine"
        description="Manage curated hamper configurations, allowed bases/add-ons, packaging fees, and bundle discounts."
        action={<HamperConfigForm products={products} />}
      />

      {configs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
          No hamper configurations in database yet. Create one or run catalog seed on Overview.
        </div>
      ) : (
        <ul className="space-y-3">
          {configs.map((cfg) => (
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
                  <p className="mt-1 text-xs text-muted-foreground">
                    Bases: {cfg.baseProductSlugs.length || 'All eligible'} · Add-ons:{' '}
                    {cfg.allowedAddonSlugs.length || 'All eligible'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <HamperConfigForm
                  config={cfg}
                  products={products}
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
                <DeleteButton
                  label={cfg.title}
                  onDelete={deleteHamperConfigAction.bind(null, cfg.slug)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
