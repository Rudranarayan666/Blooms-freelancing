import { site } from "@/config/site"
import { PageHeader } from "@/features/admin/components/page-header"
import { SaveButton } from "@/features/admin/components/save-button"
import { SettingsToggles } from "@/features/admin/components/settings-toggles"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { requireAdminSession } from "@/server/auth/admin-auth"

export default async function SettingsAdminPage() {
  await requireAdminSession()
  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Settings"
        description="Store contact details and display preferences."
        action={<SaveButton />}
      />

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Contact details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="phone">WhatsApp / phone number</Label>
            <Input id="phone" defaultValue={site.phone} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" defaultValue={site.email} />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="address">Store address</Label>
            <Input id="address" defaultValue={site.address} />
          </div>
        </div>
      </section>

      <section className="mt-6 rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Display</h2>
        <SettingsToggles />
      </section>

      <div className="mt-6 flex justify-end">
        <SaveButton />
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        This is the content management shell. Connect a database to make settings persist.
      </p>
    </div>
  )
}
