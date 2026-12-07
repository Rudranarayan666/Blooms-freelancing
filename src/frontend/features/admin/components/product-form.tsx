'use client'

import { useRef, useState, useTransition } from 'react'
import Image from 'next/image'
import { Plus, Upload, X, Loader2 } from 'lucide-react'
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
import type { Product, Category } from '@/shared/types/catalog'
import { saveProduct } from '@/app/admin/dashboard/actions'
import { readValidatedImageFiles } from '@/frontend/features/admin/image-helpers'

export function ProductForm({
  product,
  categories,
  trigger,
}: {
  product?: Product
  categories: Category[]
  trigger?: React.ReactElement
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [images, setImages] = useState<string[]>(product?.images ?? [])
  const [selectedCats, setSelectedCats] = useState<string[]>(product?.categories ?? [])
  const [bestSeller, setBestSeller] = useState(Boolean(product?.bestSeller))
  const [availability, setAvailability] = useState(product?.availability ?? 'in-stock')
  const [inStock, setInStock] = useState(product?.inStock ?? true)
  const [trackInventory, setTrackInventory] = useState(Boolean(product?.trackInventory))
  const [shippingType, setShippingType] = useState<'local-fresh' | 'pan-india'>(
    product?.shippingType ?? 'pan-india',
  )
  const [isHamperBase, setIsHamperBase] = useState(Boolean(product?.isHamperBase))
  const [isHamperAddon, setIsHamperAddon] = useState(product?.isHamperAddon ?? true)
  const fileRef = useRef<HTMLInputElement>(null)

  async function handleFiles(files: FileList | null) {
    const urls = await readValidatedImageFiles(files)
    if (urls.length) setImages((prev) => [...prev, ...urls])
  }

  function toggleCat(slug: string) {
    setSelectedCats((prev) =>
      prev.includes(slug) ? prev.filter((c) => c !== slug) : [...prev, slug],
    )
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const fd = new FormData(form)
    fd.set('images', images.join('\n'))
    fd.set('categories', selectedCats.join(','))
    fd.set('bestSeller', bestSeller ? 'true' : 'false')
    fd.set('availability', availability)
    fd.set('inStock', inStock ? 'true' : 'false')
    fd.set('trackInventory', trackInventory ? 'true' : 'false')
    fd.set('shippingType', shippingType)
    fd.set('isHamperBase', isHamperBase ? 'true' : 'false')
    fd.set('isHamperAddon', isHamperAddon ? 'true' : 'false')
    if (product) fd.set('originalSlug', product.slug)

    startTransition(async () => {
      const res = await saveProduct(fd)
      if (res.ok) {
        toast.success(res.message)
        setOpen(false)
      } else {
        toast.error(res.message)
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          trigger ?? (
            <Button className="gap-2">
              <Plus className="h-4 w-4" aria-hidden />
              Add New Product
            </Button>
          )
        }
      />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{product ? 'Edit product' : 'Add new product'}</DialogTitle>
          <DialogDescription>
            Fill in the details below. Images upload to Cloudinary when configured.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="name">Product name</Label>
              <Input id="name" name="name" defaultValue={product?.name} required />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="sku">SKU (Optional)</Label>
              <Input id="sku" name="sku" defaultValue={product?.sku} placeholder="BB-ROSE-01" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="price">Current Price (₹)</Label>
              <Input id="price" name="price" type="number" min={0} defaultValue={product?.price} required />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="originalPrice">Original Price (₹)</Label>
              <Input id="originalPrice" name="originalPrice" type="number" min={0} defaultValue={product?.originalPrice} placeholder="Optional MRP" />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" name="description" rows={3} defaultValue={product?.description} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="productDetails">Product Details (one per line)</Label>
            <Textarea id="productDetails" name="productDetails" rows={3} defaultValue={product?.productDetails?.join('\n')} placeholder="e.g. Red Roses: 12&#10;Premium Wrapping: Yes" />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="pleaseNote">Please Note</Label>
            <Textarea id="pleaseNote" name="pleaseNote" rows={2} defaultValue={product?.pleaseNote} placeholder="e.g. Actual product may vary slightly..." />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Images</Label>
            <div className="flex flex-wrap gap-2">
              {images.map((img, i) => (
                <span key={i} className="relative h-20 w-20 overflow-hidden rounded-md border border-border">
                  <Image src={img || '/placeholder.svg'} alt="" fill className="object-cover" sizes="80px" />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                    className="absolute right-0.5 top-0.5 rounded-full bg-background/80 p-0.5 text-foreground"
                    aria-label="Remove image"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary"
              >
                <Upload className="h-4 w-4" />
                Upload
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg, image/png, image/webp"
                multiple
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>Categories</Label>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => {
                const active = selectedCats.includes(c.slug)
                return (
                  <button
                    key={c.slug}
                    type="button"
                    onClick={() => toggleCat(c.slug)}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border text-muted-foreground hover:border-primary'
                    }`}
                  >
                    {c.name}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="shippingType">Delivery Coverage</Label>
              <select
                id="shippingType"
                value={shippingType}
                onChange={(e) => setShippingType(e.target.value as 'local-fresh' | 'pan-india')}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="pan-india">Pan-India Shipping</option>
                <option value="local-fresh">Mumbai &amp; Thane Fresh Only</option>
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="weightGrams">Parcel Weight (g)</Label>
              <Input
                id="weightGrams"
                name="weightGrams"
                type="number"
                min={50}
                defaultValue={product?.weightGrams ?? 500}
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md border border-border p-3">
            <div>
              <Label htmlFor="stock-toggle">In Stock</Label>
              <p className="text-xs text-muted-foreground">Is this product available for purchase?</p>
            </div>
            <Switch id="stock-toggle" checked={inStock} onCheckedChange={setInStock} />
          </div>

          <div className="flex items-center justify-between rounded-md border border-border p-3">
            <div>
              <Label htmlFor="track-inv-toggle">Strict Stock Tracking</Label>
              <p className="text-xs text-muted-foreground">Atomically deduct stock quantity on checkout.</p>
            </div>
            <Switch
              id="track-inv-toggle"
              checked={trackInventory}
              onCheckedChange={setTrackInventory}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="stockQuantity">Stock Quantity</Label>
              <Input
                id="stockQuantity"
                name="stockQuantity"
                type="number"
                min={0}
                defaultValue={product?.stockQuantity ?? 0}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="lowStockThreshold">Low Stock Alert</Label>
              <Input
                id="lowStockThreshold"
                name="lowStockThreshold"
                type="number"
                min={0}
                defaultValue={product?.lowStockThreshold ?? 3}
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md border border-border p-3">
            <div>
              <Label htmlFor="availability-toggle">Made to order</Label>
              <p className="text-xs text-muted-foreground">Off means the item is kept in inventory.</p>
            </div>
            <Switch
              id="availability-toggle"
              checked={availability === 'made-to-order'}
              onCheckedChange={(v) => setAvailability(v ? 'made-to-order' : 'in-stock')}
            />
          </div>

          <div className="flex items-center justify-between rounded-md border border-border p-3">
            <div>
              <Label htmlFor="best-toggle">Best seller</Label>
              <p className="text-xs text-muted-foreground">Show on the homepage best sellers row.</p>
            </div>
            <Switch id="best-toggle" checked={bestSeller} onCheckedChange={setBestSeller} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <Label htmlFor="hamper-base-toggle" className="text-xs">Hamper Base</Label>
              <Switch id="hamper-base-toggle" checked={isHamperBase} onCheckedChange={setIsHamperBase} />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <Label htmlFor="hamper-addon-toggle" className="text-xs">Hamper Add-on</Label>
              <Switch id="hamper-addon-toggle" checked={isHamperAddon} onCheckedChange={setIsHamperAddon} />
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t pt-4">
            <Label className="font-semibold">SEO Configuration</Label>
            <div className="mt-2 flex flex-col gap-2">
              <Label htmlFor="seoTitle" className="text-xs">SEO Title</Label>
              <Input id="seoTitle" name="seoTitle" defaultValue={product?.seoTitle} placeholder="Custom page title for search engines" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="seoDescription" className="text-xs">SEO Description</Label>
              <Textarea id="seoDescription" name="seoDescription" rows={2} defaultValue={product?.seoDescription} placeholder="Meta description for search engines" />
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending} className="gap-2">
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {product ? 'Save changes' : 'Add product'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
