'use client'

import { useTransition, useState, useRef } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import type { SiteContent } from '@/types/site'
import { saveSiteContent } from '@/app/admin/dashboard/actions'
import Image from 'next/image'
import { ArrowLeft, ArrowRight, X, Upload } from 'lucide-react'

function fileToDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

export function ContentForm({ content }: { content: SiteContent }) {
  const [pending, startTransition] = useTransition()
  const [announcementEnabled, setAnnouncementEnabled] = useState(content.announcementEnabled ?? true)
  const [showCollections, setShowCollections] = useState(content.showCollections !== false)
  const [showGiftDiscovery, setShowGiftDiscovery] = useState(content.showGiftDiscovery !== false)
  const [banners, setBanners] = useState<string[]>(content.banners ?? [])
  const [bannerUrlInput, setBannerUrlInput] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return
    const validFiles = []
    for (const file of Array.from(files)) {
      if (file.size > 5 * 1024 * 1024) {
        toast.error(`Image ${file.name} is too large. Please upload files under 5MB.`)
        continue
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        toast.error(`Invalid file type for ${file.name}. Only JPG, PNG, and WebP are allowed.`)
        continue
      }
      validFiles.push(file)
    }
    if (!validFiles.length) return
    const urls = await Promise.all(validFiles.map(fileToDataUrl))
    setBanners((prev) => [...prev, ...urls])
  }

  function moveBanner(idx: number, dir: -1 | 1) {
    setBanners((prev) => {
      const target = idx + dir
      if (target < 0 || target >= prev.length) return prev
      const copy = [...prev]
      const [item] = copy.splice(idx, 1)
      copy.splice(target, 0, item)
      return copy
    })
  }

  function addBannerUrl() {
    const trimmed = bannerUrlInput.trim()
    if (!trimmed) return
    if (!trimmed.startsWith('https://') && !trimmed.startsWith('/')) {
      toast.error('Banner URL must start with https:// or /')
      return
    }
    setBanners((prev) => [...prev, trimmed])
    setBannerUrlInput('')
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('announcementEnabled', announcementEnabled ? 'true' : 'false')
    fd.set('showCollections', showCollections ? 'true' : 'false')
    fd.set('showGiftDiscovery', showGiftDiscovery ? 'true' : 'false')
    fd.set('banners', banners.join('\n'))
    startTransition(async () => {
      const res = await saveSiteContent(fd)
      if (res.ok) toast.success(res.message)
      else toast.error(res.message)
    })
  }

  return (
    <form onSubmit={onSubmit} className="max-w-2xl">
      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Announcement bar</h2>
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex items-center justify-between rounded-md border border-border p-3">
            <div>
              <Label htmlFor="announcement-toggle">Show Announcement Bar</Label>
              <p className="text-xs text-muted-foreground">Toggle visibility on the live site.</p>
            </div>
            <Switch id="announcement-toggle" checked={announcementEnabled} onCheckedChange={setAnnouncementEnabled} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="announcement">Announcement text</Label>
            <Input id="announcement" name="announcement" defaultValue={content.announcement} />
          </div>
        </div>
      </section>

      <Separator className="my-6" />

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Homepage Merchandising &amp; Promise</h2>
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="featuredSectionTitle">Top Featured Section Heading</Label>
            <Input
              id="featuredSectionTitle"
              name="featuredSectionTitle"
              defaultValue={content.featuredSectionTitle || 'The popular picks'}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="heroHeadline">Brand Promise Headline</Label>
            <Input id="heroHeadline" name="heroHeadline" defaultValue={content.heroHeadline} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="heroSubtext">Brand Promise Subtext</Label>
            <Textarea id="heroSubtext" name="heroSubtext" rows={2} defaultValue={content.heroSubtext} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="promiseTitle">Promise Panel Title</Label>
            <Input
              id="promiseTitle"
              name="promiseTitle"
              defaultValue={content.promiseTitle || 'Our Promise to You ♡'}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="promiseBody">Promise Panel Body</Label>
            <Textarea
              id="promiseBody"
              name="promiseBody"
              rows={3}
              defaultValue={content.promiseBody}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="promiseFooter">Promise Signature Line</Label>
            <Input
              id="promiseFooter"
              name="promiseFooter"
              defaultValue={content.promiseFooter || 'Crafted with petals, delivered with love. ♡'}
            />
          </div>

          <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <Label htmlFor="show-collections-toggle">Collections Grid</Label>
                <p className="text-xs text-muted-foreground">Show Collections showcase</p>
              </div>
              <Switch
                id="show-collections-toggle"
                checked={showCollections}
                onCheckedChange={setShowCollections}
              />
            </div>
            <div className="flex items-center justify-between rounded-md border border-border p-3">
              <div>
                <Label htmlFor="show-discovery-toggle">Gift Discovery Strip</Label>
                <p className="text-xs text-muted-foreground">Show Occasion / Budget &amp; Finder</p>
              </div>
              <Switch
                id="show-discovery-toggle"
                checked={showGiftDiscovery}
                onCheckedChange={setShowGiftDiscovery}
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <Label>Hero Banners (Optional)</Label>
            <p className="text-xs text-muted-foreground mb-2">Upload multiple horizontal images or paste URLs to show a homepage rotating slider.</p>
            <div className="flex flex-wrap gap-2">
              {banners.map((img, i) => (
                <span key={`${img}-${i}`} className="relative h-24 w-36 overflow-hidden rounded-md border border-border">
                  <Image src={img || '/placeholder.svg'} alt="" fill className="object-cover" sizes="144px" />
                  <button
                    type="button"
                    onClick={() => setBanners((prev) => prev.filter((_, idx) => idx !== i))}
                    className="absolute right-0.5 top-0.5 rounded-full bg-background/90 p-0.5 text-foreground shadow"
                    aria-label="Remove image"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-2 bg-black/60 py-1 text-white">
                    <button
                      type="button"
                      disabled={i === 0}
                      onClick={() => moveBanner(i, -1)}
                      aria-label="Move banner left"
                      className="rounded p-0.5 hover:bg-white/20 disabled:opacity-30"
                    >
                      <ArrowLeft className="h-3 w-3" />
                    </button>
                    <span className="text-[10px] font-medium">#{i + 1}</span>
                    <button
                      type="button"
                      disabled={i === banners.length - 1}
                      onClick={() => moveBanner(i, 1)}
                      aria-label="Move banner right"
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
                className="flex h-24 w-32 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary"
              >
                <Upload className="h-4 w-4" />
                Upload Banner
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
            <div className="mt-2 flex gap-2">
              <Input
                value={bannerUrlInput}
                onChange={(e) => setBannerUrlInput(e.target.value)}
                placeholder="Or paste banner image URL (https://... or /banners/...)"
                className="h-8 text-xs"
              />
              <Button type="button" variant="outline" size="sm" onClick={addBannerUrl}>
                Add URL
              </Button>
            </div>
          </div>
        </div>
      </section>

      <Separator className="my-6" />

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">About page</h2>
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="aboutTitle">About heading</Label>
            <Input id="aboutTitle" name="aboutTitle" defaultValue={content.aboutTitle} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="aboutBody">About body</Label>
            <Textarea id="aboutBody" name="aboutBody" rows={6} defaultValue={content.aboutBody} />
          </div>
        </div>
      </section>

      <Separator className="my-6" />

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Contact Details</h2>
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="contactPhone">Phone Number</Label>
            <Input id="contactPhone" name="contactPhone" defaultValue={content.contactPhone} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="contactEmail">Email Address</Label>
            <Input id="contactEmail" name="contactEmail" type="email" defaultValue={content.contactEmail} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="contactAddress">Studio Address</Label>
            <Textarea id="contactAddress" name="contactAddress" rows={3} defaultValue={content.contactAddress} />
          </div>
        </div>
      </section>

      <div className="mt-6 flex justify-end">
        <Button type="submit" disabled={pending} className="gap-2">
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          Save Changes
        </Button>
      </div>
    </form>
  )
}
