'use client'

import { useMemo, useState, useTransition } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Copy, Download, ExternalLink, Eye, EyeOff, Pencil, Search, Star } from 'lucide-react'
import { toast } from 'sonner'
import type { AdminProduct, Category } from '@/shared/types/catalog'
import {
  escapeCsvCell,
  formatPrice,
  getDiscountInfo,
  isUnoptimizedImageSrc,
} from '@/frontend/lib/format'
import { ProductForm } from '@/frontend/features/admin/components/product-form'
import { DeleteButton } from '@/frontend/features/admin/components/delete-button'
import { cloneProduct, deleteProduct, quickUpdateProduct } from '@/frontend/lib/admin-api'
import { Button } from '@/frontend/components/ui/button'
import { Input } from '@/frontend/components/ui/input'
import { cn } from '@/frontend/lib/utils'

type StatusFilter = 'all' | 'in-stock' | 'out-of-stock' | 'best-seller' | 'on-sale' | 'archived'

export function ProductsAdminClient({
  products,
  categories,
  canManageCost = true,
}: {
  products: AdminProduct[]
  categories: Category[]
  canManageCost?: boolean
}) {
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [busySlug, setBusySlug] = useState<string | null>(null)
  const [, startTransition] = useTransition()
  const categoryNameBySlug = useMemo(
    () => new Map(categories.map((c) => [c.slug, c.name])),
    [categories],
  )

  const summary = useMemo(() => {
    const outOfStock = products.filter((p) => p.inStock === false && p.active !== false).length
    const archived = products.filter((p) => p.active === false).length
    const bestSellers = products.filter((p) => p.bestSeller && p.active !== false).length
    const onSale = products.filter(
      (p) => getDiscountInfo(p.price, p.originalPrice).hasDiscount && p.active !== false,
    ).length
    return { total: products.length, outOfStock, archived, bestSellers, onSale }
  }, [products])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return products.filter((p) => {
      if (categoryFilter !== 'all' && !p.categories.includes(categoryFilter)) return false
      if (statusFilter === 'archived' && p.active !== false) return false
      if (statusFilter !== 'archived' && statusFilter !== 'all' && p.active === false) return false
      if (statusFilter === 'in-stock' && p.inStock === false) return false
      if (statusFilter === 'out-of-stock' && p.inStock !== false) return false
      if (statusFilter === 'best-seller' && !p.bestSeller) return false
      if (statusFilter === 'on-sale' && !getDiscountInfo(p.price, p.originalPrice).hasDiscount) return false
      if (q) {
        const hay = `${p.name} ${p.slug} ${p.categories.join(' ')}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [products, query, statusFilter, categoryFilter])

  function runQuickUpdate(
    slug: string,
    patch: { inStock?: boolean; bestSeller?: boolean; active?: boolean },
  ) {
    setBusySlug(slug)
    startTransition(async () => {
      try {
        const res = await quickUpdateProduct(slug, patch)
        if (res.ok) toast.success(res.message)
        else toast.error(res.message)
      } finally {
        setBusySlug(null)
      }
    })
  }

  function handleClone(slug: string) {
    setBusySlug(slug)
    startTransition(async () => {
      try {
        const res = await cloneProduct(slug)
        if (res.ok) toast.success(res.message)
        else toast.error(res.message)
      } finally {
        setBusySlug(null)
      }
    })
  }

  function handleExportCsv() {
    if (!filtered.length) {
      toast.error('No products in current filter to export.')
      return
    }
    const esc = (v: string | number | boolean | undefined | null) => escapeCsvCell(v)
    const header = ['Slug', 'Name', 'Price', 'Original Price', 'Availability', 'In Stock', 'Stock Qty', 'Best Seller', 'Visible', 'Categories']
    const rows = filtered.map((p) => [
      esc(p.slug),
      esc(p.name),
      esc(p.price),
      esc(p.originalPrice ?? ''),
      esc(p.availability),
      esc(p.inStock !== false),
      esc(p.stockQuantity ?? 0),
      esc(Boolean(p.bestSeller)),
      esc(p.active !== false),
      esc(p.categories.join('; ')),
    ])
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `bloom-blossom-products-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${filtered.length} product(s).`)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products by name, slug, or category..."
              className="pl-9"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          >
            <option value="all">All categories ({categories.length})</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
          <Button type="button" variant="outline" size="sm" onClick={handleExportCsv} className="gap-1.5">
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              ['all', `All (${summary.total})`],
              ['in-stock', 'In Stock'],
              ['out-of-stock', `Out of Stock (${summary.outOfStock})`],
              ['best-seller', `Best Sellers (${summary.bestSellers})`],
              ['on-sale', `On Sale (${summary.onSale})`],
              ['archived', `Archived (${summary.archived})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={cn(
                'rounded-full border px-3 py-1 font-medium transition-colors',
                statusFilter === key
                  ? 'border-foreground bg-foreground text-white'
                  : 'border-border bg-background text-muted-foreground hover:border-foreground/50 hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Price</th>
                <th className="px-4 py-3 font-medium">Quick Controls</th>
                <th className="px-4 py-3 font-medium">Categories</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((p) => {
                const { hasDiscount, percent } = getDiscountInfo(p.price, p.originalPrice)
                const isArchived = p.active === false
                const isBusy = busySlug === p.slug
                return (
                  <tr
                    key={p.slug}
                    className={cn(
                      'transition-colors hover:bg-muted/30',
                      isArchived && 'bg-muted/30 opacity-75',
                    )}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-md border border-border bg-muted/40">
                          <Image
                            src={p.images[0] || '/logo/bloom-blossom-logo.png'}
                            alt={p.name}
                            fill
                            unoptimized={isUnoptimizedImageSrc(p.images[0])}
                            className="object-cover"
                            sizes="44px"
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{p.name}</p>
                          <p className="truncate text-[11px] text-muted-foreground">/{p.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-foreground">
                      <div className="flex flex-col">
                        <span className="font-medium tabular-nums">{formatPrice(p.price)}</span>
                        {canManageCost && typeof p.costPrice === 'number' && (
                          <span className="text-[11px] text-muted-foreground">
                            Cost: {formatPrice(p.costPrice)}
                          </span>
                        )}
                        {hasDiscount && (
                          <span className="text-[11px] text-muted-foreground">
                            <span className="line-through">{formatPrice(p.originalPrice!)}</span> ·{' '}
                            <span className="font-semibold text-primary">{percent}% OFF</span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => runQuickUpdate(p.slug, { inStock: p.inStock === false })}
                          className={cn(
                            'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                            p.inStock === false
                              ? 'border-destructive/40 bg-destructive/10 text-destructive'
                              : 'border-emerald-300 bg-emerald-50 text-emerald-800',
                          )}
                          title="Click to toggle In Stock / Out of Stock"
                        >
                          {p.inStock === false
                            ? 'Out of stock'
                            : p.availability === 'made-to-order'
                              ? 'Made to order'
                              : typeof p.stockQuantity === 'number' && p.stockQuantity > 0
                                ? `In stock (${p.stockQuantity})`
                                : 'In stock'}
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => runQuickUpdate(p.slug, { bestSeller: !p.bestSeller })}
                          aria-label={p.bestSeller ? 'Remove from Best Sellers' : 'Mark as Best Seller'}
                          title="Toggle Best Seller"
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                            p.bestSeller
                              ? 'border-amber-300 bg-amber-50 text-amber-800'
                              : 'border-border text-muted-foreground hover:text-foreground',
                          )}
                        >
                          <Star className={cn('h-3 w-3', p.bestSeller && 'fill-current')} />
                          Best
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => runQuickUpdate(p.slug, { active: isArchived })}
                          aria-label={isArchived ? 'Show product on store' : 'Archive product'}
                          title={isArchived ? 'Hidden from store — click to unarchive' : 'Visible on store — click to archive'}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors',
                            isArchived
                              ? 'border-border bg-muted text-muted-foreground'
                              : 'border-border bg-background text-foreground hover:bg-muted',
                          )}
                        >
                          {isArchived ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                          {p.status === 'draft' ? 'Draft' : isArchived ? 'Archived' : 'Live'}
                        </button>
                      </div>
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 text-xs text-muted-foreground">
                      {p.categories.length > 0
                        ? p.categories.map((slug) => categoryNameBySlug.get(slug) || slug).join(', ')
                        : 'Uncategorized'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {!isArchived && (
                          <Link
                            href={`/product/${p.slug}`}
                            target="_blank"
                            aria-label={`View ${p.name} on storefront`}
                            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleClone(p.slug)}
                          aria-label={`Duplicate ${p.name}`}
                          title="Duplicate as draft copy"
                          className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <ProductForm
                          product={p}
                          categories={categories}
                          canManageCost={canManageCost}
                          trigger={
                            <button
                              type="button"
                              aria-label={`Edit ${p.name}`}
                              className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-primary"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          }
                        />
                        <DeleteButton label={p.name} onDelete={deleteProduct.bind(null, p.slug)} />
                      </div>
                    </td>
                  </tr>
                )
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-muted-foreground">
                    No matching products found. Try clearing filters or add a new product.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
