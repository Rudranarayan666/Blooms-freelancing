'use client'

import { useRef, useState, useTransition } from 'react'
import Image from 'next/image'
import { Plus, Loader2, Upload, X } from 'lucide-react'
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
import type { Category } from '@/shared/types/catalog'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { saveCategory } from '@/frontend/lib/admin-api'
import { formatBytesCompact, readCompressedImageFiles } from '@/frontend/features/admin/image-helpers'

export function CategoryForm({
  category,
  trigger,
}: {
  category?: Category
  trigger?: React.ReactElement
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [icon, setIcon] = useState<string>(category?.icon ?? '')
  const [iconUrlInput, setIconUrlInput] = useState('')
  const [featured, setFeatured] = useState<boolean>(Boolean(category?.featured))
  const [showOnHomepage, setShowOnHomepage] = useState<boolean>(category?.showOnHomepage ?? true)
  const fileRef = useRef<HTMLInputElement>(null)

  async function handleFiles(files: FileList | null) {
    const compressed = await readCompressedImageFiles(files)
    if (compressed[0]) {
      setIcon(compressed[0].dataUrl)
      toast.success(
        `Optimized thumbnail: ${formatBytesCompact(compressed[0].originalBytes)} → ${formatBytesCompact(compressed[0].compressedBytes)}`,
      )
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('icon', icon)
    fd.set('featured', featured ? 'true' : 'false')
    fd.set('showOnHomepage', showOnHomepage ? 'true' : 'false')
    if (category) fd.set('originalSlug', category.slug)
    startTransition(async () => {
      const res = await saveCategory(fd)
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
      setIcon(category?.icon ?? '')
      setIconUrlInput('')
      setFeatured(Boolean(category?.featured))
      setShowOnHomepage(category?.showOnHomepage ?? true)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        render={
          trigger ?? (
            <Button className="gap-2">
              <Plus className="h-4 w-4" aria-hidden />
              Add Category
            </Button>
          )
        }
      />
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{category ? 'Edit category' : 'Add category'}</DialogTitle>
          <DialogDescription>Categories appear in the chip row and shop filters.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-2 sm:col-span-2">
              <Label htmlFor="cat-name">Category Name</Label>
              <Input id="cat-name" name="name" defaultValue={category?.name} required />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="cat-order">Display Order</Label>
              <Input
                id="cat-order"
                name="order"
                type="number"
                defaultValue={category?.order ?? 0}
                placeholder="0"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="cat-label">Display Label (Optional, e.g. with emoji)</Label>
            <Input
              id="cat-label"
              name="label"
              defaultValue={category?.label}
              placeholder="e.g. 🎂 Cake (defaults to Name)"
            />
          </div>
          
          <div className="flex flex-col gap-2">
            <Label>Collection Cover Image (optional)</Label>
            <div className="flex items-center gap-4">
              {icon && (
                <div className="relative h-16 w-16 overflow-hidden rounded-md border border-border bg-muted">
                  <Image
                    src={icon}
                    alt={`${category?.name || 'Category'} cover preview`}
                    fill
                    sizes="64px"
                    unoptimized={isUnoptimizedImageSrc(icon)}
                    className="object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setIcon('')}
                    className="absolute right-0.5 top-0.5 rounded-full bg-background/85 p-0.5 text-foreground"
                    aria-label="Remove cover image"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {!icon && (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex h-16 w-16 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  <Upload className="h-4 w-4" />
                  Upload
                </button>
              )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg, image/png, image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
            </div>
              <p className="text-xs text-muted-foreground">Upload a photo or paste a Cloudinary URL to override this category&apos;s homepage Collections card image. If left blank, a distinct product photo is picked automatically.</p>
            <div className="flex gap-2">
              <Input
                value={iconUrlInput}
                onChange={(e) => setIconUrlInput(e.target.value)}
                placeholder="Paste thumbnail URL (https://res.cloudinary.com/...)"
                className="h-8 text-xs"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const trimmed = iconUrlInput.trim()
                  if (!trimmed) return
                  if (!trimmed.startsWith('https://') && !trimmed.startsWith('/')) {
                    toast.error('URL must start with https:// or /')
                    return
                  }
                  setIcon(trimmed)
                  setIconUrlInput('')
                }}
              >
                Use URL
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="cat-blurb">Short description</Label>
            <Textarea id="cat-blurb" name="blurb" rows={2} defaultValue={category?.blurb} />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="cat-parent">Parent Category Slug (Optional subcategory link)</Label>
            <Input
              id="cat-parent"
              name="parentSlug"
              defaultValue={category?.parentSlug}
              placeholder="e.g. hamper (leave blank for top-level)"
              className="text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center justify-between rounded-md border border-border p-2.5">
              <Label htmlFor="cat-featured" className="text-xs">Featured</Label>
              <Switch id="cat-featured" checked={featured} onCheckedChange={setFeatured} />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-2.5">
              <Label htmlFor="cat-home" className="text-xs">Show on Home</Label>
              <Switch id="cat-home" checked={showOnHomepage} onCheckedChange={setShowOnHomepage} />
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t pt-4">
            <Label className="font-semibold">SEO Configuration</Label>
            <div className="flex flex-col gap-2 mt-2">
              <Label htmlFor="seoTitle" className="text-xs">SEO Title</Label>
              <Input id="seoTitle" name="seoTitle" defaultValue={category?.seoTitle} placeholder="Custom page title for search engines" />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="seoDescription" className="text-xs">SEO Description</Label>
              <Textarea id="seoDescription" name="seoDescription" rows={2} defaultValue={category?.seoDescription} placeholder="Meta description for search engines" />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending} className="gap-2">
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {category ? 'Save changes' : 'Add category'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
