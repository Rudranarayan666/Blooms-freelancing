'use client'

import { useState, useTransition } from 'react'
import { Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/frontend/components/ui/dialog'
import { Input } from '@/frontend/components/ui/input'
import { Textarea } from '@/frontend/components/ui/textarea'
import { Label } from '@/frontend/components/ui/label'
import { Switch } from '@/frontend/components/ui/switch'
import { Button } from '@/frontend/components/ui/button'
import { saveHamperConfigAction } from '@/frontend/lib/admin-api'
import type { HamperConfig } from '@/shared/types/commerce'
import type { Product } from '@/shared/types/catalog'

export function HamperConfigForm({
  config,
  products,
  trigger,
}: {
  config?: HamperConfig
  products: Product[]
  trigger?: React.ReactElement
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [baseSlugs, setBaseSlugs] = useState<string[]>(config?.baseProductSlugs ?? [])
  const [addonSlugs, setAddonSlugs] = useState<string[]>(config?.allowedAddonSlugs ?? [])
  const [allowPersonalisation, setAllowPersonalisation] = useState(
    config?.allowPersonalisation ?? true,
  )
  const [active, setActive] = useState(config?.active ?? true)
  const [featured, setFeatured] = useState(Boolean(config?.featured))

  function toggleSlug(list: string[], setList: (v: string[]) => void, slug: string) {
    setList(list.includes(slug) ? list.filter((s) => s !== slug) : [...list, slug])
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const rawSlug = config?.slug || String(fd.get('slug') || '')
    const slug = rawSlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
    startTransition(async () => {
      const res = await saveHamperConfigAction({
        slug,
        title: String(fd.get('title') || ''),
        description: String(fd.get('description') || ''),
        baseProductSlugs: baseSlugs,
        allowedAddonSlugs: addonSlugs,
        basePackagingFee: Number(fd.get('basePackagingFee') || 0),
        discountPercent: Number(fd.get('discountPercent') || 0),
        maxAddons: Number(fd.get('maxAddons') || 5),
        allowPersonalisation,
        active,
        featured,
      })
      if (res.ok) {
        toast.success(res.message)
        setOpen(false)
      } else {
        toast.error(res.message)
      }
    })
  }

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setBaseSlugs(config?.baseProductSlugs ?? [])
      setAddonSlugs(config?.allowedAddonSlugs ?? [])
      setAllowPersonalisation(config?.allowPersonalisation ?? true)
      setActive(config?.active ?? true)
      setFeatured(Boolean(config?.featured))
    }
    setOpen(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          trigger ?? (
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              New Hamper Config
            </Button>
          )
        }
      />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{config ? `Edit ${config.title}` : 'Create Hamper Configuration'}</DialogTitle>
          <DialogDescription>
            Control curated base products, allowed add-ons, packaging fee, and bundle discount.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="hamper-slug">Config Slug</Label>
              <Input
                id="hamper-slug"
                name="slug"
                defaultValue={config?.slug}
                disabled={Boolean(config)}
                placeholder="signature-custom-hamper"
                required={!config}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="hamper-title">Title</Label>
              <Input id="hamper-title" name="title" defaultValue={config?.title} required />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="hamper-desc">Description</Label>
            <Textarea id="hamper-desc" name="description" rows={2} defaultValue={config?.description} />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="pkg-fee">Packaging Fee (₹)</Label>
              <Input
                id="pkg-fee"
                name="basePackagingFee"
                type="number"
                min={0}
                defaultValue={config?.basePackagingFee ?? 0}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="bundle-disc">Bundle Discount (%)</Label>
              <Input
                id="bundle-disc"
                name="discountPercent"
                type="number"
                min={0}
                max={50}
                defaultValue={config?.discountPercent ?? 0}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="max-addons">Max Add-ons</Label>
              <Input
                id="max-addons"
                name="maxAddons"
                type="number"
                min={1}
                max={15}
                defaultValue={config?.maxAddons ?? 5}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Eligible Base Products ({baseSlugs.length || 'All if empty'})</Label>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-border p-2">
              {products.map((p) => {
                const selected = baseSlugs.includes(p.slug)
                return (
                  <button
                    key={p.slug}
                    type="button"
                    onClick={() => toggleSlug(baseSlugs, setBaseSlugs, p.slug)}
                    className={`rounded-full border px-2.5 py-1 text-xs ${
                      selected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border text-muted-foreground'
                    }`}
                  >
                    {p.name}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Allowed Add-ons ({addonSlugs.length || 'All if empty'})</Label>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-border p-2">
              {products.map((p) => {
                const selected = addonSlugs.includes(p.slug)
                return (
                  <button
                    key={p.slug}
                    type="button"
                    onClick={() => toggleSlug(addonSlugs, setAddonSlugs, p.slug)}
                    className={`rounded-full border px-2.5 py-1 text-xs ${
                      selected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border text-muted-foreground'
                    }`}
                  >
                    {p.name}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex items-center justify-between rounded-md border border-border p-2.5">
              <Label htmlFor="hamper-personalisation-switch" className="text-xs">Personalisation</Label>
              <Switch
                id="hamper-personalisation-switch"
                checked={allowPersonalisation}
                onCheckedChange={setAllowPersonalisation}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-2.5">
              <Label htmlFor="hamper-active-switch" className="text-xs">Active</Label>
              <Switch id="hamper-active-switch" checked={active} onCheckedChange={setActive} />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-2.5">
              <Label htmlFor="hamper-featured-switch" className="text-xs">Featured</Label>
              <Switch id="hamper-featured-switch" checked={featured} onCheckedChange={setFeatured} />
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending} className="gap-2">
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Hamper Config
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
