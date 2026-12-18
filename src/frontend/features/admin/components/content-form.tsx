'use client'

import Link from 'next/link'
import { useTransition, useState, useRef } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/frontend/components/ui/input'
import { Textarea } from '@/frontend/components/ui/textarea'
import { Label } from '@/frontend/components/ui/label'
import { Separator } from '@/frontend/components/ui/separator'
import { Switch } from '@/frontend/components/ui/switch'
import { Button } from '@/frontend/components/ui/button'
import type { PolicyOverride, SiteContent } from '@/shared/types/site'
import { isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { policies } from '@/shared/config/policies'
import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { saveSiteContent } from '@/frontend/lib/admin-api'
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

const DEFAULT_TRUST_PILLARS = [
  {
    title: 'Crafted fresh to order',
    body: 'Nothing sits pre-packed on a shelf. Each bouquet and hamper is arranged after your order is confirmed.',
  },
  {
    title: 'Transparent flower substitutions',
    body: 'If a seasonal flower or ribbon shade runs low, we substitute with equal or higher value—or confirm with you first.',
  },
  {
    title: 'Mumbai fresh & pan-India gifts',
    body: 'Fresh bouquets dispatch within Mumbai & Thane in 24–48 hours. Hampers and crochet keepsakes ship across India.',
  },
]

const DEFAULT_ABOUT_CARDS = [
  {
    title: 'Handmade to Order',
    body: 'Nothing sits on a shelf. Every bouquet and hamper is crafted the moment your prepaid order is confirmed.',
  },
  {
    title: 'For Every Occasion',
    body: 'Birthdays, anniversaries, proposals, weddings, and nikah ceremonies — curated bouquets and hampers designed for the moment.',
  },
  {
    title: 'Direct Studio Care',
    body: 'Message our Thane team on WhatsApp for custom ribbon themes, colour requests, or express Mumbai delivery slots.',
  },
]

export function ContentForm({ content }: { content: SiteContent }) {
  const [pending, startTransition] = useTransition()
  const [announcementEnabled, setAnnouncementEnabled] = useState(content.announcementEnabled ?? true)
  const [showCollections, setShowCollections] = useState(content.showCollections !== false)
  const [showGiftDiscovery, setShowGiftDiscovery] = useState(content.showGiftDiscovery !== false)
  const [banners, setBanners] = useState<string[]>(content.banners ?? [])
  const [bannerUrlInput, setBannerUrlInput] = useState('')
  const [heroImage, setHeroImage] = useState<string>(content.heroImage || '')
  const [selectedPolicySlug, setSelectedPolicySlug] = useState(policies[0]?.slug || 'terms-and-conditions')
  const [policyDrafts, setPolicyDrafts] = useState<Record<string, PolicyOverride>>(() => {
    const initial: Record<string, PolicyOverride> = {}
    for (const p of content.policyOverrides ?? []) {
      initial[p.slug] = p
    }
    return initial
  })
  const fileRef = useRef<HTMLInputElement>(null)
  const heroFileRef = useRef<HTMLInputElement>(null)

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

  async function handleHeroFile(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      toast.error(`Image ${file.name} exceeds 5MB.`)
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Only JPG, PNG, and WebP images are allowed.')
      return
    }
    const url = await fileToDataUrl(file)
    setHeroImage(url)
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    fd.set('announcementEnabled', announcementEnabled ? 'true' : 'false')
    fd.set('showCollections', showCollections ? 'true' : 'false')
    fd.set('showGiftDiscovery', showGiftDiscovery ? 'true' : 'false')
    fd.set('banners', banners.join('\n'))
    fd.set('heroImage', heroImage)
    fd.set('policyOverridesJson', JSON.stringify(Object.values(policyDrafts).filter((p) => p.body.trim())))
    startTransition(async () => {
      const res = await saveSiteContent(fd)
      if (res.ok) toast.success(res.message)
      else toast.error(res.message)
    })
  }

  const trustPillars =
    content.trustPillars && content.trustPillars.length >= 3
      ? content.trustPillars
      : DEFAULT_TRUST_PILLARS
  const aboutCards =
    content.aboutHighlights && content.aboutHighlights.length >= 3
      ? content.aboutHighlights
      : DEFAULT_ABOUT_CARDS
  const activePolicyMeta = policies.find((p) => p.slug === selectedPolicySlug)
  const activePolicyDraft = policyDrafts[selectedPolicySlug] ?? {
    slug: selectedPolicySlug,
    title: activePolicyMeta?.title || '',
    body: '',
  }

  return (
    <form onSubmit={onSubmit} className="max-w-4xl">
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
            <Label htmlFor="announcement">Primary Announcement Text</Label>
            <Input id="announcement" name="announcement" defaultValue={content.announcement} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="announcementHighlights">Rotating Marquee Highlights (one per line)</Label>
            <Textarea
              id="announcementHighlights"
              name="announcementHighlights"
              rows={3}
              defaultValue={(content.announcementHighlights ?? []).join('\n')}
              placeholder="HANDCRAFTED FRESH TO ORDER IN THANE"
            />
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
            <Label htmlFor="heroSubtext">Hero / Brand Subtext</Label>
            <Textarea id="heroSubtext" name="heroSubtext" rows={2} defaultValue={content.heroSubtext} />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Editorial Hero &amp; About Studio Photo</Label>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative h-20 w-28 overflow-hidden rounded-md border border-border bg-muted/40">
                <Image
                  src={heroImage || DEFAULT_PRODUCT_IMAGE}
                  alt="Hero editorial preview"
                  fill
                  unoptimized={isUnoptimizedImageSrc(heroImage)}
                  className="object-cover"
                  sizes="112px"
                />
              </div>
              <div className="flex flex-1 flex-col gap-2">
                <div className="flex gap-2">
                  <Input
                    value={heroImage}
                    onChange={(e) => setHeroImage(e.target.value)}
                    placeholder="https://res.cloudinary.com/..."
                    className="h-8 text-xs"
                  />
                  <Button type="button" variant="outline" size="sm" onClick={() => heroFileRef.current?.click()}>
                    Upload Photo
                  </Button>
                  <input
                    ref={heroFileRef}
                    type="file"
                    accept="image/jpeg, image/png, image/webp"
                    className="hidden"
                    onChange={(e) => void handleHeroFile(e.target.files)}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Shown on Homepage Hero (when no promotional banners are active) and About page.
                </p>
              </div>
            </div>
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
              defaultValue={content.promiseFooter || 'Unique Gifts. Special Moments. ♡'}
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
                  <Image
                    src={img || '/logo/bloom-blossom-logo.png'}
                    alt={`Promotional banner ${i + 1} preview`}
                    fill
                    unoptimized={isUnoptimizedImageSrc(img)}
                    className="object-cover"
                    sizes="144px"
                  />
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
        <h2 className="text-sm font-semibold text-foreground">Homepage Value Pillars (&ldquo;Why Craft With Bloom Blossom&rdquo;)</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {trustPillars.slice(0, 3).map((item, idx) => (
            <div key={idx} className="space-y-2 rounded-md border border-border p-3">
              <Label htmlFor={`trustTitle${idx}`} className="text-xs">Card #{idx + 1} Title</Label>
              <Input id={`trustTitle${idx}`} name={`trustTitle${idx}`} defaultValue={item.title} />
              <Label htmlFor={`trustBody${idx}`} className="text-xs">Description</Label>
              <Textarea id={`trustBody${idx}`} name={`trustBody${idx}`} rows={3} defaultValue={item.body} />
            </div>
          ))}
        </div>
      </section>

      <Separator className="my-6" />

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">About Page &amp; Highlights</h2>
        <div className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="aboutTitle">About heading</Label>
            <Input id="aboutTitle" name="aboutTitle" defaultValue={content.aboutTitle} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="aboutBody">About body</Label>
            <Textarea id="aboutBody" name="aboutBody" rows={5} defaultValue={content.aboutBody} />
          </div>
          <div className="grid gap-4 pt-2 md:grid-cols-3">
            {aboutCards.slice(0, 3).map((item, idx) => (
              <div key={idx} className="space-y-2 rounded-md border border-border p-3">
                <Label htmlFor={`aboutCardTitle${idx}`} className="text-xs">Highlight #{idx + 1}</Label>
                <Input id={`aboutCardTitle${idx}`} name={`aboutCardTitle${idx}`} defaultValue={item.title} />
                <Textarea id={`aboutCardBody${idx}`} name={`aboutCardBody${idx}`} rows={3} defaultValue={item.body} />
              </div>
            ))}
          </div>
        </div>
      </section>

      <Separator className="my-6" />

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Social &amp; Map Links</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Used by footer icons, the contact page and the contact map. Links must start with https://.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="instagramUrl">Instagram link</Label>
            <Input
              id="instagramUrl"
              name="instagramUrl"
              type="url"
              defaultValue={content.instagramUrl || ''}
              placeholder="https://www.instagram.com/yourpage"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="youtubeUrl">YouTube link</Label>
            <Input
              id="youtubeUrl"
              name="youtubeUrl"
              type="url"
              defaultValue={content.youtubeUrl || ''}
              placeholder="https://www.youtube.com/@yourchannel"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="mapsUrl">Google Maps link</Label>
            <Input
              id="mapsUrl"
              name="mapsUrl"
              type="url"
              defaultValue={content.mapsUrl || ''}
              placeholder="https://maps.app.goo.gl/..."
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="mapEmbedUrl">Map embed URL</Label>
            <Input
              id="mapEmbedUrl"
              name="mapEmbedUrl"
              type="url"
              defaultValue={content.mapEmbedUrl || ''}
              placeholder="https://www.google.com/maps?q=...&output=embed"
            />
          </div>
        </div>
      </section>

      <Separator className="my-6" />

      <section className="rounded-lg border border-border bg-card p-5">
        <h2 className="text-sm font-semibold text-foreground">Store Policy Overrides</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Customize any footer policy page. Leave the body blank to keep Bloom Blossom&apos;s default text. Separate paragraphs with a blank line.
        </p>
        <div className="mt-4 space-y-3">
          <select
            value={selectedPolicySlug}
            onChange={(e) => setSelectedPolicySlug(e.target.value)}
            aria-label="Select policy page to edit"
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            {policies.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.title} (/policies/{p.slug})
              </option>
            ))}
          </select>
          <div className="flex flex-col gap-2">
            <Label htmlFor="policy-title-override" className="text-xs">Policy Title</Label>
            <Input
              id="policy-title-override"
              value={activePolicyDraft.title}
              onChange={(e) =>
                setPolicyDrafts((prev) => ({
                  ...prev,
                  [selectedPolicySlug]: { ...activePolicyDraft, slug: selectedPolicySlug, title: e.target.value },
                }))
              }
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="policy-body-override" className="text-xs">Custom Policy Content (optional override)</Label>
            <Textarea
              id="policy-body-override"
              rows={5}
              value={activePolicyDraft.body}
              onChange={(e) =>
                setPolicyDrafts((prev) => ({
                  ...prev,
                  [selectedPolicySlug]: { ...activePolicyDraft, slug: selectedPolicySlug, body: e.target.value },
                }))
              }
              placeholder="Leave empty to use default storefront policy text, or enter custom paragraphs separated by blank lines..."
            />
          </div>
        </div>
      </section>

      <div className="mt-4 rounded-lg border border-border bg-muted/40 p-4 text-xs text-muted-foreground">
        Looking for Phone, Email, Studio Address, or Delivery Fees?{' '}
        <Link href="/admin/dashboard/settings" className="font-semibold text-foreground underline">
          Manage them in Store Settings →
        </Link>
      </div>

      <input type="hidden" name="contactPhone" value={content.contactPhone} />
      <input type="hidden" name="contactEmail" value={content.contactEmail} />
      <input type="hidden" name="contactAddress" value={content.contactAddress} />

      <div className="mt-6 flex justify-end">
        <Button type="submit" disabled={pending} className="gap-2">
          {pending && <Loader2 className="h-4 w-4 animate-spin" />}
          Save Changes
        </Button>
      </div>
    </form>
  )
}
