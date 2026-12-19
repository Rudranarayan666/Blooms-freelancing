'use client'

import { useRef, useState, useTransition } from 'react'
import Image from 'next/image'
import { ArrowLeft, ArrowRight, Plus, Star, Upload, X, Loader2 } from 'lucide-react'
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
import type { AdminProduct, Category, ProductStatus } from '@/shared/types/catalog'
import { getDiscountInfo, formatPrice, isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { saveProduct } from '@/frontend/lib/admin-api'
import {
  formatBytesCompact,
  readCompressedImageFiles,
} from '@/frontend/features/admin/image-helpers'

export function ProductForm({
  product,
  categories,
  trigger,
  canManageCost = true,
}: {
  product?: AdminProduct
  categories: Category[]
  trigger?: React.ReactElement
  canManageCost?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [images, setImages] = useState<string[]>(product?.images ?? [])
  const [imageUrlInput, setImageUrlInput] = useState('')
  const [selectedCats, setSelectedCats] = useState<string[]>(product?.categories ?? [])
  const [bestSeller, setBestSeller] = useState(Boolean(product?.bestSeller))
  const [availability, setAvailability] = useState(product?.availability ?? 'in-stock')
  const [inStock, setInStock] = useState(product?.inStock ?? true)
  const [activeOnStore, setActiveOnStore] = useState(product?.active ?? true)
  const [status, setStatus] = useState<ProductStatus>(
    product?.status ?? (product?.active === false ? 'archived' : 'published'),
  )
  const [trackInventory, setTrackInventory] = useState(Boolean(product?.trackInventory))
  const [shippingType, setShippingType] = useState<'local-fresh' | 'pan-india'>(
    product?.shippingType ?? 'pan-india',
  )
  const [isHamperBase, setIsHamperBase] = useState(Boolean(product?.isHamperBase))
  const [isHamperAddon, setIsHamperAddon] = useState(product?.isHamperAddon ?? true)
  const [partialPaymentEnabled, setPartialPaymentEnabled] = useState(
    Boolean(product?.partialPaymentEnabled),
  )
  const [pricePreview, setPricePreview] = useState<string>(product ? String(product.price) : '')
  const [mrpPreview, setMrpPreview] = useState<string>(
    product?.originalPrice ? String(product.originalPrice) : '',
  )
  const [compressionNote, setCompressionNote] = useState<string>('')
  const fileRef = useRef<HTMLInputElement>(null)

  async function handleFiles(files: FileList | null) {
    const compressed = await readCompressedImageFiles(files)
    if (!compressed.length) return
    setImages((prev) => [...prev, ...compressed.map((c) => c.dataUrl)])
    const totalOrig = compressed.reduce((s, c) => s + c.originalBytes, 0)
    const totalOpt = compressed.reduce((s, c) => s + c.compressedBytes, 0)
    const pct = totalOrig > 0 ? Math.max(0, Math.round(((totalOrig - totalOpt) / totalOrig) * 100)) : 0
    const summary = `Compressed ${compressed.length} photo(s): ${formatBytesCompact(totalOrig)} → ${formatBytesCompact(totalOpt)} (-${pct}%)`
    setCompressionNote(summary)
    toast.success(summary)
  }

  function toggleCat(slug: string) {
    setSelectedCats((prev) =>
      prev.includes(slug) ? prev.filter((c) => c !== slug) : [...prev, slug],
    )
  }

  function moveImage(index: number, dir: -1 | 1) {
    setImages((prev) => {
      const target = index + dir
      if (target < 0 || target >= prev.length) return prev
      const copy = [...prev]
      const [item] = copy.splice(index, 1)
      copy.splice(target, 0, item)
      return copy
    })
  }

  function makePrimaryImage(index: number) {
    setImages((prev) => {
      if (index <= 0 || index >= prev.length) return prev
      const copy = [...prev]
      const [item] = copy.splice(index, 1)
      return [item, ...copy]
    })
  }

  function addImageUrl() {
    const trimmed = imageUrlInput.trim()
    if (!trimmed) return
    if (!trimmed.startsWith('https://') && !trimmed.startsWith('/')) {
      toast.error('Image URL must start with https:// or /')
      return
    }
    setImages((prev) => [...prev, trimmed])
    setImageUrlInput('')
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
    fd.set('active', activeOnStore ? 'true' : 'false')
    fd.set('status', status)
    fd.set('trackInventory', trackInventory ? 'true' : 'false')
    fd.set('shippingType', shippingType)
    fd.set('isHamperBase', isHamperBase ? 'true' : 'false')
    fd.set('isHamperAddon', isHamperAddon ? 'true' : 'false')
    fd.set('partialPaymentEnabled', partialPaymentEnabled ? 'true' : 'false')
    if (product) {
      fd.set('originalSlug', product.slug)
      if (product.variants?.length) {
        fd.set('variantsJson', JSON.stringify(product.variants))
      }
    }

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

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (next) {
      setImages(product?.images ?? [])
      setImageUrlInput('')
      setSelectedCats(product?.categories ?? [])
      setBestSeller(Boolean(product?.bestSeller))
      setAvailability(product?.availability ?? 'in-stock')
      setInStock(product?.inStock ?? true)
      setActiveOnStore(product?.active ?? true)
      setStatus(product?.status ?? (product?.active === false ? 'archived' : 'published'))
      setTrackInventory(Boolean(product?.trackInventory))
      setShippingType(product?.shippingType ?? 'pan-india')
      setIsHamperBase(Boolean(product?.isHamperBase))
      setIsHamperAddon(product?.isHamperAddon ?? true)
      setPartialPaymentEnabled(Boolean(product?.partialPaymentEnabled))
      setPricePreview(product ? String(product.price) : '')
      setMrpPreview(product?.originalPrice ? String(product.originalPrice) : '')
      setCompressionNote('')
    }
  }

  const parsedPrice = Number(pricePreview || 0)
  const parsedMrp = Number(mrpPreview || 0)
  const discountPreview = getDiscountInfo(parsedPrice, parsedMrp > 0 ? parsedMrp : undefined)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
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
          <div className="flex flex-col gap-2">
            <Label htmlFor="name">Product name</Label>
            <Input id="name" name="name" defaultValue={product?.name} required />
          </div>

          {!product && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="customSlug">Custom URL Slug (Optional)</Label>
              <Input
                id="customSlug"
                name="customSlug"
                placeholder="Auto-generated from name if left blank (e.g. rose-chocolate-box)"
                className="text-xs"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="price">
                Current Price (₹){!canManageCost ? ' (Owner/Admin only)' : ''}
              </Label>
              <Input
                id="price"
                name="price"
                type="number"
                min={1}
                defaultValue={product?.price}
                onChange={(e) => setPricePreview(e.target.value)}
                readOnly={!canManageCost && Boolean(product)}
                className={!canManageCost && product ? 'bg-muted/60 text-muted-foreground' : undefined}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="originalPrice">
                Original MRP (₹){!canManageCost ? ' (Owner/Admin only)' : ''}
              </Label>
              <Input
                id="originalPrice"
                name="originalPrice"
                type="number"
                min={0}
                defaultValue={product?.originalPrice ?? ''}
                onChange={(e) => setMrpPreview(e.target.value)}
                readOnly={!canManageCost && Boolean(product)}
                className={!canManageCost && product ? 'bg-muted/60 text-muted-foreground' : undefined}
                placeholder="Blank removes discount"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {canManageCost && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="costPrice">Internal Cost Price (₹ — Owner/Admin Only)</Label>
                <Input
                  id="costPrice"
                  name="costPrice"
                  type="number"
                  min={0}
                  step="0.01"
                  defaultValue={product?.costPrice ?? ''}
                  placeholder="Never exposed to storefront"
                />
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="displayOrder">Homepage Display Order</Label>
              <Input
                id="displayOrder"
                name="displayOrder"
                type="number"
                defaultValue={product?.displayOrder ?? 0}
              />
            </div>
          </div>

          {discountPreview.hasDiscount && (
            <p className="rounded-md bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
              Live discount preview: <strong>{discountPreview.percent}% OFF</strong> (Customer saves{' '}
              {formatPrice(discountPreview.savings)})
            </p>
          )}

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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Images (First = Cover, Second = Hover photo · Auto-compressed WebP)</Label>
              {compressionNote && (
                <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                  {compressionNote}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {images.map((img, i) => (
                <span key={`${img}-${i}`} className="group relative h-24 w-24 overflow-hidden rounded-md border border-border bg-muted/40">
                  <Image
                    src={img || '/logo/bloom-blossom-logo.png'}
                    alt={`${product?.name || 'Product'} photo ${i + 1}`}
                    fill
                    unoptimized={isUnoptimizedImageSrc(img)}
                    className="object-cover"
                    sizes="96px"
                  />
                  <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {i === 0 ? 'Cover' : i === 1 ? 'Hover' : `#${i + 1}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                    className="absolute right-1 top-1 rounded-full bg-background/90 p-0.5 text-foreground shadow"
                    aria-label="Remove image"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/65 py-1 text-white">
                    <button
                      type="button"
                      disabled={i === 0}
                      onClick={() => moveImage(i, -1)}
                      aria-label="Move image left"
                      className="rounded p-0.5 hover:bg-white/20 disabled:opacity-30"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                    {i > 0 && (
                      <button
                        type="button"
                        onClick={() => makePrimaryImage(i)}
                        aria-label="Set as cover image"
                        className="rounded p-0.5 hover:bg-white/20"
                      >
                        <Star className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={i === images.length - 1}
                      onClick={() => moveImage(i, 1)}
                      aria-label="Move image right"
                      className="rounded p-0.5 hover:bg-white/20 disabled:opacity-30"
                    >
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                </span>
              ))}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary"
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
                onChange={(e) => {
                  void handleFiles(e.target.files)
                  e.target.value = ''
                }}
              />
            </div>
            <div className="flex gap-2">
              <Input
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder="Or paste image URL (https://res.cloudinary.com/...)"
                className="h-8 text-xs"
              />
              <Button type="button" variant="outline" size="sm" onClick={addImageUrl}>
                Add URL
              </Button>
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

          <div className="flex flex-col gap-2">
            <Label htmlFor="sku">SKU Code (Optional)</Label>
            <Input
              id="sku"
              name="sku"
              defaultValue={product?.sku}
              placeholder="e.g. BB-ROSE-001"
            />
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

          <div className="flex items-center justify-between rounded-md border border-border p-3">
            <div>
              <Label htmlFor="active-toggle">Visible on Storefront</Label>
              <p className="text-xs text-muted-foreground">Turn off to archive/hide without deleting.</p>
            </div>
            <Switch
              id="active-toggle"
              checked={activeOnStore}
              onCheckedChange={(checked) => {
                setActiveOnStore(checked)
                setStatus(checked ? 'published' : 'archived')
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="product-status">Publish Status</Label>
              <select
                id="product-status"
                value={status}
                onChange={(e) => {
                  const next = e.target.value as ProductStatus
                  setStatus(next)
                  setActiveOnStore(next === 'published')
                }}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="published">Published (Live)</option>
                <option value="draft">Draft (Hidden)</option>
                <option value="archived">Archived (Hidden)</option>
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="tags">Discovery Tags (comma-separated)</Label>
              <Input
                id="tags"
                name="tags"
                defaultValue={product?.tags?.join(', ')}
                placeholder="trending, new-arrival, new"
              />
              <p className="text-[11px] text-muted-foreground">
                Used by Gift Finder &amp; Trending shelves: <span className="font-medium">trending</span>, <span className="font-medium">new-arrival</span>, <span className="font-medium">new</span>.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="subcategories">Subcategories (comma-separated)</Label>
              <Input
                id="subcategories"
                name="subcategories"
                defaultValue={product?.subcategories?.join(', ')}
                placeholder="e.g. eid-special, two-row"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="partial-pay-toggle">
                Allow Partial Payment{!canManageCost ? ' (Owner/Admin only)' : ''} — Min Advance %
              </Label>
              <div className="flex items-center gap-2">
                <Switch
                  id="partial-pay-toggle"
                  checked={partialPaymentEnabled}
                  disabled={!canManageCost}
                  onCheckedChange={setPartialPaymentEnabled}
                />
                <Input
                  id="minAdvancePercent"
                  name="minAdvancePercent"
                  type="number"
                  min={10}
                  max={100}
                  defaultValue={product?.minAdvancePercent ?? 50}
                  readOnly={!partialPaymentEnabled || !canManageCost}
                  className={!partialPaymentEnabled || !canManageCost ? 'bg-muted/60 text-muted-foreground' : undefined}
                />
              </div>
            </div>
          </div>
          
          <div className="flex flex-col gap-2 border-t pt-4">
            <Label className="font-semibold">SEO Configuration</Label>
            <div className="flex flex-col gap-2 mt-2">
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
