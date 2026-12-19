'use client'

import { useState, useTransition } from 'react'
import { Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/frontend/components/ui/input'
import { Switch } from '@/frontend/components/ui/switch'
import { Button } from '@/frontend/components/ui/button'
import { quickUpdateInventoryAction } from '@/frontend/lib/admin-api'
import type { Product } from '@/shared/types/catalog'

export function InventoryRowEditor({
  product,
  canManageCost = true,
}: {
  product: Product
  canManageCost?: boolean
}) {
  const [pending, startTransition] = useTransition()
  const [price, setPrice] = useState(String(product.price))
  const [originalPrice, setOriginalPrice] = useState(
    product.originalPrice ? String(product.originalPrice) : '',
  )
  const [stockQuantity, setStockQuantity] = useState(String(product.stockQuantity ?? 0))
  const [lowStockThreshold, setLowStockThreshold] = useState(
    String(product.lowStockThreshold ?? 3),
  )
  const [trackInventory, setTrackInventory] = useState(Boolean(product.trackInventory))
  const [inStock, setInStock] = useState(product.inStock !== false)

  function handleSave() {
    const trimmedStock = stockQuantity.trim()
    const parsedStock = Number(trimmedStock)
    if (trimmedStock === '' || !Number.isInteger(parsedStock) || parsedStock < 0) {
      toast.error('Stock quantity must be a whole number (0 or higher).')
      return
    }
    const trimmedThreshold = lowStockThreshold.trim()
    const parsedThreshold = Number(trimmedThreshold)
    if (trimmedThreshold === '' || !Number.isInteger(parsedThreshold) || parsedThreshold < 0) {
      toast.error('Low stock threshold must be a whole number (0 or higher).')
      return
    }
    const parsedPrice = Number(price)
    if (canManageCost && (!Number.isFinite(parsedPrice) || parsedPrice < 1)) {
      toast.error('Price must be at least ₹1.')
      return
    }
    const nextInStock = trackInventory && parsedStock === 0 ? false : inStock
    if (nextInStock !== inStock) setInStock(nextInStock)
    startTransition(async () => {
      const res = await quickUpdateInventoryAction({
        slug: product.slug,
        price: canManageCost ? parsedPrice : product.price,
        originalPrice: canManageCost
          ? originalPrice.trim()
            ? Number(originalPrice)
            : ''
          : product.originalPrice ?? '',
        stockQuantity: parsedStock,
        lowStockThreshold: parsedThreshold,
        trackInventory,
        inStock: nextInStock,
      })
      if (res.ok) toast.success(res.message)
      else toast.error(res.message)
    })
  }

  const isLow = trackInventory && Number(stockQuantity) <= Number(lowStockThreshold)

  return (
    <tr className="align-middle transition-colors hover:bg-muted/30">
      <td className="px-4 py-3">
        <p className="font-medium text-foreground">{product.name}</p>
        <p className="text-xs text-muted-foreground">
          {product.sku ? `${product.sku} · ` : ''}/{product.slug}
        </p>
        {isLow && (
          <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
            Low Stock
          </span>
        )}
      </td>
      <td className="px-3 py-3">
        <Input
          type="number"
          min={1}
          value={price}
          disabled={!canManageCost}
          onChange={(e) => setPrice(e.target.value)}
          className="h-8 w-24 text-xs disabled:opacity-60"
          aria-label={`Price for ${product.name}`}
        />
      </td>
      <td className="px-3 py-3">
        <Input
          type="number"
          min={0}
          value={originalPrice}
          disabled={!canManageCost}
          placeholder="—"
          onChange={(e) => setOriginalPrice(e.target.value)}
          className="h-8 w-24 text-xs disabled:opacity-60"
          aria-label={`Original MRP for ${product.name}`}
        />
      </td>
      <td className="px-3 py-3">
        <Input
          type="number"
          min={0}
          step={1}
          value={stockQuantity}
          onChange={(e) => setStockQuantity(e.target.value)}
          className="h-8 w-20 text-xs"
          aria-label={`Stock quantity for ${product.name}`}
        />
      </td>
      <td className="px-3 py-3">
        <Input
          type="number"
          min={0}
          step={1}
          value={lowStockThreshold}
          onChange={(e) => setLowStockThreshold(e.target.value)}
          className="h-8 w-20 text-xs"
          aria-label={`Low threshold for ${product.name}`}
        />
      </td>
      <td className="px-3 py-3">
        <Switch
          checked={trackInventory}
          onCheckedChange={setTrackInventory}
          aria-label={`Track inventory for ${product.name}`}
        />
      </td>
      <td className="px-3 py-3">
        <Switch
          checked={inStock}
          onCheckedChange={setInStock}
          aria-label={`In stock toggle for ${product.name}`}
        />
      </td>
      <td className="px-4 py-3 text-right">
        <Button
          type="button"
          size="sm"
          onClick={handleSave}
          disabled={pending}
          className="h-8 gap-1.5 text-xs"
        >
          {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Save
        </Button>
      </td>
    </tr>
  )
}
