'use client'

import { useState, useTransition } from 'react'
import { Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Textarea } from '@/frontend/components/ui/textarea'
import { Input } from '@/frontend/components/ui/input'
import { Label } from '@/frontend/components/ui/label'
import { Switch } from '@/frontend/components/ui/switch'
import { Button } from '@/frontend/components/ui/button'
import { saveSiteSettingsAction } from '@/app/admin/dashboard/actions'
import type { SiteSettings, StoreMode } from '@/shared/types/commerce'

export function SettingsForm({ initial }: { initial: SiteSettings }) {
  const [pending, startTransition] = useTransition()
  const [confirmModeSwitch, setConfirmModeSwitch] = useState(false)
  const [form, setForm] = useState({
    contactPhone: initial.contactPhone,
    contactEmail: initial.contactEmail,
    contactAddress: initial.contactAddress,
    showFloatingWhatsApp: initial.showFloatingWhatsApp,
    showBestSellers: initial.showBestSellers,
    showTestimonials: initial.showTestimonials,
    freeShippingThresholdLocal: String(initial.freeShippingThresholdLocal),
    freeShippingThresholdPanIndia: String(initial.freeShippingThresholdPanIndia),
    localShippingFee: String(initial.localShippingFee),
    panIndiaShippingFee: String(initial.panIndiaShippingFee),
    localPincodePrefixes: initial.localPincodePrefixes.join(', '),
    customHamperEnabled: initial.customHamperEnabled,
    couponsEnabled: initial.couponsEnabled,
    reviewsRequireApproval: initial.reviewsRequireApproval,
    storeMode: (initial.storeMode || 'NORMAL') as StoreMode,
    maintenanceMessage: initial.maintenanceMessage || '',
    storeModeReason: initial.storeModeReason || '',
    partialPaymentEnabled: Boolean(initial.partialPaymentEnabled),
  })

  const modeChanged = form.storeMode !== initial.storeMode

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (modeChanged && !confirmModeSwitch) {
      toast.error('Please confirm website availability mode change before saving.')
      return
    }
    const prefixes = form.localPincodePrefixes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)

    startTransition(async () => {
      const res = await saveSiteSettingsAction({
        contactPhone: form.contactPhone,
        contactEmail: form.contactEmail,
        contactAddress: form.contactAddress,
        showFloatingWhatsApp: form.showFloatingWhatsApp,
        showBestSellers: form.showBestSellers,
        showTestimonials: form.showTestimonials,
        freeShippingThresholdLocal: Number(form.freeShippingThresholdLocal),
        freeShippingThresholdPanIndia: Number(form.freeShippingThresholdPanIndia),
        localShippingFee: Number(form.localShippingFee),
        panIndiaShippingFee: Number(form.panIndiaShippingFee),
        localPincodePrefixes: prefixes,
        customHamperEnabled: form.customHamperEnabled,
        couponsEnabled: form.couponsEnabled,
        reviewsRequireApproval: form.reviewsRequireApproval,
        storeMode: form.storeMode,
        maintenanceMessage: form.maintenanceMessage,
        storeModeReason: form.storeModeReason,
        storeModeConfirm: confirmModeSwitch,
        partialPaymentEnabled: form.partialPaymentEnabled,
      })
      if (res.ok) {
        setConfirmModeSwitch(false)
        toast.success(res.message)
      } else {
        toast.error(res.message)
      }
    })
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Contact details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="phone">WhatsApp / phone number</Label>
            <Input
              id="phone"
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              required
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              required
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="address">Store address</Label>
            <Input
              id="address"
              value={form.contactAddress}
              onChange={(e) => setForm({ ...form, contactAddress: e.target.value })}
              required
            />
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Shipping &amp; Zone Rules</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="local-fee">Mumbai &amp; Thane Fee (₹)</Label>
            <Input
              id="local-fee"
              type="number"
              min={0}
              value={form.localShippingFee}
              onChange={(e) => setForm({ ...form, localShippingFee: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="local-free">Mumbai &amp; Thane Free Above (₹)</Label>
            <Input
              id="local-free"
              type="number"
              min={0}
              value={form.freeShippingThresholdLocal}
              onChange={(e) => setForm({ ...form, freeShippingThresholdLocal: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pan-fee">Pan-India Fee (₹)</Label>
            <Input
              id="pan-fee"
              type="number"
              min={0}
              value={form.panIndiaShippingFee}
              onChange={(e) => setForm({ ...form, panIndiaShippingFee: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pan-free">Pan-India Free Above (₹)</Label>
            <Input
              id="pan-free"
              type="number"
              min={0}
              value={form.freeShippingThresholdPanIndia}
              onChange={(e) => setForm({ ...form, freeShippingThresholdPanIndia: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="prefixes">Local Mumbai/Thane Pincode Prefixes (comma-separated)</Label>
            <Input
              id="prefixes"
              value={form.localPincodePrefixes}
              onChange={(e) => setForm({ ...form, localPincodePrefixes: e.target.value })}
              placeholder="400, 401, 421"
            />
          </div>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Storefront &amp; Business Controls</h2>
        <div className="mt-4 divide-y divide-border">
          {[
            {
              id: 'showFloatingWhatsApp',
              label: 'Show floating WhatsApp button',
              value: form.showFloatingWhatsApp,
              onChange: (v: boolean) => setForm({ ...form, showFloatingWhatsApp: v }),
            },
            {
              id: 'showBestSellers',
              label: 'Feature Best Sellers on homepage',
              value: form.showBestSellers,
              onChange: (v: boolean) => setForm({ ...form, showBestSellers: v }),
            },
            {
              id: 'showTestimonials',
              label: 'Show customer testimonials / standards',
              value: form.showTestimonials,
              onChange: (v: boolean) => setForm({ ...form, showTestimonials: v }),
            },
            {
              id: 'customHamperEnabled',
              label: 'Enable Custom Hamper Engine',
              value: form.customHamperEnabled,
              onChange: (v: boolean) => setForm({ ...form, customHamperEnabled: v }),
            },
            {
              id: 'couponsEnabled',
              label: 'Enable Coupon Discounts at Checkout',
              value: form.couponsEnabled,
              onChange: (v: boolean) => setForm({ ...form, couponsEnabled: v }),
            },
            {
              id: 'reviewsRequireApproval',
              label: 'Require Admin Approval Before Publishing Reviews',
              value: form.reviewsRequireApproval,
              onChange: (v: boolean) => setForm({ ...form, reviewsRequireApproval: v }),
            },
            {
              id: 'partialPaymentEnabled',
              label: 'Enable Split/Partial Advance Payments [Change Request — Off Until Approved]',
              value: form.partialPaymentEnabled,
              onChange: (v: boolean) => setForm({ ...form, partialPaymentEnabled: v }),
            },
          ].map((row) => (
            <div key={row.id} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
              <Label htmlFor={row.id} className="cursor-pointer text-sm font-normal text-foreground">
                {row.label}
              </Label>
              <Switch id={row.id} checked={row.value} onCheckedChange={row.onChange} />
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Website Availability &amp; Maintenance Controls</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Controls storefront checkout and customer availability without stopping admin access or Razorpay webhooks.
        </p>
        <div className="mt-4 space-y-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="storeMode">Active Storefront Mode</Label>
            <select
              id="storeMode"
              value={form.storeMode}
              onChange={(e) => {
                setForm({ ...form, storeMode: e.target.value as StoreMode })
                setConfirmModeSwitch(false)
              }}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="NORMAL">NORMAL — Full Shopping &amp; Checkout Active</option>
              <option value="PAUSE_NEW_ORDERS">PAUSE_NEW_ORDERS — Browsing Active, Checkout Blocked</option>
              <option value="MAINTENANCE_MODE">MAINTENANCE_MODE — Storefront Maintenance Screen</option>
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="storeModeReason">Operator Reason (Audit Log / Checkout Notice)</Label>
            <Input
              id="storeModeReason"
              value={form.storeModeReason}
              onChange={(e) => setForm({ ...form, storeModeReason: e.target.value })}
              placeholder="e.g. Eid rush order cap reached until tomorrow"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="maintenanceMessage">Customer Maintenance Message</Label>
            <Textarea
              id="maintenanceMessage"
              rows={2}
              value={form.maintenanceMessage}
              onChange={(e) => setForm({ ...form, maintenanceMessage: e.target.value })}
            />
          </div>
          {modeChanged && (
            <div className="flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/5 p-3">
              <Label htmlFor="confirm-mode-switch" className="text-xs font-medium text-foreground">
                Confirm switching mode from {initial.storeMode} to {form.storeMode}
              </Label>
              <Switch
                id="confirm-mode-switch"
                checked={confirmModeSwitch}
                onCheckedChange={setConfirmModeSwitch}
              />
            </div>
          )}
        </div>
      </section>

      <div className="flex justify-end">
        <Button type="submit" disabled={pending} className="gap-2">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Business Settings
        </Button>
      </div>
    </form>
  )
}
