'use client'

import { useState, useTransition } from 'react'
import { Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { saveSettings } from '@/app/admin/dashboard/actions'
import type { SiteContent } from '@/types/site'

export function SettingsForm({ initial }: { initial: SiteContent }) {
  const [pending, startTransition] = useTransition()
  const [showFloatingWhatsApp, setShowFloatingWhatsApp] = useState(
    initial.showFloatingWhatsApp !== false,
  )

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('showFloatingWhatsApp', showFloatingWhatsApp ? 'true' : 'false')
    startTransition(async () => {
      const res = await saveSettings(fd)
      if (res.ok) toast.success(res.message)
      else toast.error(res.message)
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Contact details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="contactPhone">WhatsApp / phone number</Label>
            <Input
              id="contactPhone"
              name="contactPhone"
              defaultValue={initial.contactPhone}
              required
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="contactEmail">Email</Label>
            <Input
              id="contactEmail"
              name="contactEmail"
              type="email"
              defaultValue={initial.contactEmail}
              required
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="contactAddress">Store address</Label>
            <Input
              id="contactAddress"
              name="contactAddress"
              defaultValue={initial.contactAddress}
              required
            />
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Fixed Prepaid Delivery Fee</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Set `0` to confirm shipping charges manually via WhatsApp based on delivery pincode.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="deliveryFee">Fixed Delivery Fee (₹)</Label>
            <Input
              id="deliveryFee"
              name="deliveryFee"
              type="number"
              min={0}
              defaultValue={initial.deliveryFee ?? 0}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="freeDeliveryAbove">Free Delivery Above (₹)</Label>
            <Input
              id="freeDeliveryAbove"
              name="freeDeliveryAbove"
              type="number"
              min={0}
              defaultValue={initial.freeDeliveryAbove ?? 999}
            />
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Social &amp; Maps Links</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Customize storefront social icons and Google Maps links across the homepage, contact page, and footer.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="instagramUrl">Instagram URL</Label>
            <Input
              id="instagramUrl"
              name="instagramUrl"
              type="url"
              defaultValue={initial.instagramUrl || ''}
              placeholder="https://www.instagram.com/bloomblossom12"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="youtubeUrl">YouTube URL</Label>
            <Input
              id="youtubeUrl"
              name="youtubeUrl"
              type="url"
              defaultValue={initial.youtubeUrl || ''}
              placeholder="https://www.youtube.com/@BloomBlossom-12"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="mapsUrl">Google Maps Directions URL</Label>
            <Input
              id="mapsUrl"
              name="mapsUrl"
              type="url"
              defaultValue={initial.mapsUrl || ''}
              placeholder="https://www.google.com/maps/..."
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="mapEmbedUrl">Google Maps Embed URL</Label>
            <Input
              id="mapEmbedUrl"
              name="mapEmbedUrl"
              type="url"
              defaultValue={initial.mapEmbedUrl || ''}
              placeholder="https://www.google.com/maps?q=...&output=embed"
            />
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Display Preferences</h2>
        <div className="mt-4 flex items-center justify-between">
          <div>
            <Label htmlFor="showFloatingWhatsApp" className="cursor-pointer text-sm font-normal">
              Show floating WhatsApp concierge button on storefront
            </Label>
          </div>
          <Switch
            id="showFloatingWhatsApp"
            checked={showFloatingWhatsApp}
            onCheckedChange={setShowFloatingWhatsApp}
          />
        </div>
      </section>

      <div className="flex justify-end">
        <Button type="submit" disabled={pending} className="gap-2">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Settings
        </Button>
      </div>
    </form>
  )
}
