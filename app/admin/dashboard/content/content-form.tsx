'use client'

import { useTransition } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Button } from '@/components/ui/button'
import type { SiteContent } from '@/lib/data'
import { saveSiteContent } from '../actions'

export function ContentForm({ content }: { content: SiteContent }) {
  const [pending, startTransition] = useTransition()

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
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
        <div className="mt-4 flex flex-col gap-2">
          <Label htmlFor="announcement">Announcement text</Label>
          <Input id="announcement" name="announcement" defaultValue={content.announcement} />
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
