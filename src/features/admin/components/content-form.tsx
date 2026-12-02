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
import { X, Upload } from 'lucide-react'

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
  const [banners, setBanners] = useState<string[]>(content.banners ?? [])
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

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('announcementEnabled', announcementEnabled ? 'true' : 'false')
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
        <h2 className="text-sm font-semibold text-foreground">Homepage</h2>
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="heroHeadline">Hero heading</Label>
            <Input id="heroHeadline" name="heroHeadline" defaultValue={content.heroHeadline} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="heroSubtext">Hero subheading</Label>
            <Textarea id="heroSubtext" name="heroSubtext" rows={2} defaultValue={content.heroSubtext} />
          </div>
          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <Label>Hero Banners (Optional)</Label>
            <p className="text-xs text-muted-foreground mb-2">Upload multiple images to create a rotating hero slider. We recommend horizontal images.</p>
            <div className="flex flex-wrap gap-2">
              {banners.map((img, i) => (
                <span key={i} className="relative h-24 w-32 overflow-hidden rounded-md border border-border">
                  <Image src={img || '/placeholder.svg'} alt="" fill className="object-cover" sizes="128px" />
                  <button
                    type="button"
                    onClick={() => setBanners((prev) => prev.filter((_, idx) => idx !== i))}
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
