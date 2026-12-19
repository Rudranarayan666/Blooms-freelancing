'use client'

import { useState, useTransition } from 'react'
import { Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Textarea } from '@/frontend/components/ui/textarea'
import { Input } from '@/frontend/components/ui/input'
import { Label } from '@/frontend/components/ui/label'
import { Switch } from '@/frontend/components/ui/switch'
import { Button } from '@/frontend/components/ui/button'
import { saveSiteSettingsAction } from '@/frontend/lib/admin-api'
import { formatPrice } from '@/frontend/lib/format'
import type { SiteSettings, StoreMode } from '@/shared/types/commerce'

function Section({
  id,
  step,
  title,
  description,
  children,
}: {
  id: string
  step: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-6 rounded-lg border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blush text-[11px] font-bold text-plum">
          {step}
        </span>
        <div>
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function FieldHint({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] leading-relaxed text-muted-foreground">{children}</p>
}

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
    partialPaymentMinAdvance: String(initial.partialPaymentMinAdvance ?? 1500),
    partialPaymentFee: String(initial.partialPaymentFee ?? 0),
  })

  const initialMode = (initial.storeMode || 'NORMAL') as StoreMode
  const modeChanged = form.storeMode !== initialMode

  const previewLocalFee = Number(form.localShippingFee) || 0
  const previewLocalFree = Number(form.freeShippingThresholdLocal) || 0
  const previewPanFee = Number(form.panIndiaShippingFee) || 0
  const previewPanFree = Number(form.freeShippingThresholdPanIndia) || 0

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
        partialPaymentMinAdvance: Number(form.partialPaymentMinAdvance || 0),
        partialPaymentFee: Number(form.partialPaymentFee || 0),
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
    <form onSubmit={onSubmit} className="space-y-5">
      <Section
        id="settings-charges"
        step="1"
        title="Charges & delivery zones"
        description="These numbers are used for every new cart quote and order. Save, then test a pincode at checkout."
      >
        <div className="mb-4 rounded-md border border-border bg-muted/30 p-3 text-xs text-foreground">
          <span className="font-semibold">Current delivery rule: </span>
          Mumbai &amp; Thane ({form.localPincodePrefixes || 'no prefixes'}) charge{' '}
          <strong>{formatPrice(previewLocalFee)}</strong>
          {previewLocalFree > 0
            ? ` and are free from ${formatPrice(previewLocalFree)}`
            : ' with no free-delivery limit set'}
          . Rest of India charges <strong>{formatPrice(previewPanFee)}</strong>
          {previewPanFree > 0
            ? ` and is free from ${formatPrice(previewPanFree)}`
            : ' with no free-delivery limit set'}
          .
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="local-fee">Mumbai &amp; Thane delivery fee (₹)</Label>
            <Input
              id="local-fee"
              type="number"
              min={0}
              value={form.localShippingFee}
              onChange={(e) => setForm({ ...form, localShippingFee: e.target.value })}
            />
            <FieldHint>Set 0 to offer free delivery in Mumbai and Thane.</FieldHint>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="local-free">Mumbai &amp; Thane free delivery from (₹)</Label>
            <Input
              id="local-free"
              type="number"
              min={0}
              value={form.freeShippingThresholdLocal}
              onChange={(e) => setForm({ ...form, freeShippingThresholdLocal: e.target.value })}
            />
            <FieldHint>Orders of this amount or more pay no delivery fee in this zone. Set 0 for no limit.</FieldHint>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pan-fee">Rest of India delivery fee (₹)</Label>
            <Input
              id="pan-fee"
              type="number"
              min={0}
              value={form.panIndiaShippingFee}
              onChange={(e) => setForm({ ...form, panIndiaShippingFee: e.target.value })}
            />
            <FieldHint>Used for pincodes outside the Mumbai &amp; Thane list below.</FieldHint>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="pan-free">Rest of India free delivery from (₹)</Label>
            <Input
              id="pan-free"
              type="number"
              min={0}
              value={form.freeShippingThresholdPanIndia}
              onChange={(e) => setForm({ ...form, freeShippingThresholdPanIndia: e.target.value })}
            />
            <FieldHint>Set 0 for no free-delivery limit in this zone.</FieldHint>
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor="prefixes">Mumbai &amp; Thane pincode prefixes (comma-separated)</Label>
            <Input
              id="prefixes"
              value={form.localPincodePrefixes}
              onChange={(e) => setForm({ ...form, localPincodePrefixes: e.target.value })}
              placeholder="400, 401, 421"
            />
            <FieldHint>
              Any pincode that starts with these digits uses the Mumbai &amp; Thane fee. All other pincodes use
              the Rest of India fee.
            </FieldHint>
          </div>
        </div>
      </Section>

      <Section
        id="settings-payments"
        step="2"
        title="Payments & partial advance"
        description="Control whether customers can pay part online and the rest at delivery. Apply partial payment per product in the Products page."
      >
        <div className="divide-y divide-border">
          <div className="flex items-start justify-between gap-4 pb-3">
            <div>
              <Label htmlFor="partialPaymentEnabled" className="cursor-pointer text-sm font-normal text-foreground">
                Enable partial advance payments
              </Label>
              <FieldHint>
                Shows “Pay in full” and “Pay part now + rest at delivery” choices at checkout. Turn off to
                collect full payment only.
              </FieldHint>
            </div>
            <Switch
              id="partialPaymentEnabled"
              checked={form.partialPaymentEnabled}
              onCheckedChange={(v) => setForm({ ...form, partialPaymentEnabled: v })}
            />
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="partialPaymentMinAdvance">Minimum online advance (₹)</Label>
            <Input
              id="partialPaymentMinAdvance"
              type="number"
              min={0}
              value={form.partialPaymentMinAdvance}
              onChange={(e) => setForm({ ...form, partialPaymentMinAdvance: e.target.value })}
            />
            <FieldHint>
              Lowest amount a customer must pay online for a partial-payment order (for example 1500).
            </FieldHint>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="partialPaymentFee">Balance-at-delivery fee (₹)</Label>
            <Input
              id="partialPaymentFee"
              type="number"
              min={0}
              value={form.partialPaymentFee}
              onChange={(e) => setForm({ ...form, partialPaymentFee: e.target.value })}
            />
            <FieldHint>
              Extra charge added only to partial-payment orders. It is included in the balance due at
              delivery. Set 0 for no fee. If set above 0, checkout shows a “Save ₹…” badge on full payment.
            </FieldHint>
          </div>
        </div>
      </Section>

      <Section
        id="settings-features"
        step="3"
        title="Storefront features"
        description="Turn public sections and checkout features on or off without touching code."
      >
        <div className="divide-y divide-border">
          {[
            {
              id: 'showFloatingWhatsApp',
              label: 'Show floating WhatsApp button',
              hint: 'Shows the chat button on all storefront pages.',
              value: form.showFloatingWhatsApp,
              onChange: (v: boolean) => setForm({ ...form, showFloatingWhatsApp: v }),
            },
            {
              id: 'showBestSellers',
              label: 'Feature Best Sellers on homepage',
              hint: 'Shows the best-seller product section on the home page.',
              value: form.showBestSellers,
              onChange: (v: boolean) => setForm({ ...form, showBestSellers: v }),
            },
            {
              id: 'showTestimonials',
              label: 'Show customer testimonials / standards',
              hint: 'Shows the social proof section on the home page.',
              value: form.showTestimonials,
              onChange: (v: boolean) => setForm({ ...form, showTestimonials: v }),
            },
            {
              id: 'customHamperEnabled',
              label: 'Enable Custom Hamper builder',
              hint: 'Lets customers build a hamper from allowed base items and add-ons.',
              value: form.customHamperEnabled,
              onChange: (v: boolean) => setForm({ ...form, customHamperEnabled: v }),
            },
            {
              id: 'couponsEnabled',
              label: 'Enable coupon discounts at checkout',
              hint: 'Allows active coupons on the Coupons page to be applied.',
              value: form.couponsEnabled,
              onChange: (v: boolean) => setForm({ ...form, couponsEnabled: v }),
            },
            {
              id: 'reviewsRequireApproval',
              label: 'Require approval before publishing reviews',
              hint: 'New customer reviews wait on the Reviews page for approval.',
              value: form.reviewsRequireApproval,
              onChange: (v: boolean) => setForm({ ...form, reviewsRequireApproval: v }),
            },
          ].map((row) => (
            <div key={row.id} className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div>
                <Label htmlFor={row.id} className="cursor-pointer text-sm font-normal text-foreground">
                  {row.label}
                </Label>
                <FieldHint>{row.hint}</FieldHint>
              </div>
              <Switch id={row.id} checked={row.value} onCheckedChange={row.onChange} />
            </div>
          ))}
        </div>
      </Section>

      <Section
        id="settings-contact"
        step="4"
        title="Contact details"
        description="Shown in the footer, contact page, WhatsApp buttons and customer messages. Changes apply to the storefront after the public pages refresh."
      >
        <div className="grid gap-4 sm:grid-cols-2">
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
            <FieldHint>Social media and map links are on the Site Content page.</FieldHint>
          </div>
        </div>
      </Section>

      <Section
        id="settings-availability"
        step="5"
        title="Website availability & maintenance"
        description="Pause checkout or show a maintenance screen without stopping admin access or payment webhooks."
      >
        <div className="space-y-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="storeMode">Active storefront mode</Label>
            <select
              id="storeMode"
              value={form.storeMode}
              onChange={(e) => {
                setForm({ ...form, storeMode: e.target.value as StoreMode })
                setConfirmModeSwitch(false)
              }}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="NORMAL">NORMAL — shopping and checkout active</option>
              <option value="PAUSE_NEW_ORDERS">PAUSE_NEW_ORDERS — browsing active, checkout blocked</option>
              <option value="MAINTENANCE_MODE">MAINTENANCE_MODE — maintenance screen shown</option>
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="storeModeReason">Reason (audit log / checkout notice)</Label>
            <Input
              id="storeModeReason"
              value={form.storeModeReason}
              onChange={(e) => setForm({ ...form, storeModeReason: e.target.value })}
              placeholder="e.g. Eid rush order cap reached until tomorrow"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="maintenanceMessage">Customer maintenance message</Label>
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
      </Section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          All fields save together. Every change is recorded in the Admin Audit Log.
        </p>
        <Button type="submit" disabled={pending} className="gap-2">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save Business Settings
        </Button>
      </div>
    </form>
  )
}
