'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/frontend/lib/api-client'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import {
  TurnstileWidget,
  turnstileSiteKey,
} from '@/frontend/components/shared/turnstile-widget'
import { whatsappLink } from '@/shared/config/site'

export function NewsletterSubscribe({ phone }: { phone?: string }) {
  const [contact, setContact] = useState('')
  const [website, setWebsite] = useState('')
  const [saving, setSaving] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileReset, setTurnstileReset] = useState(0)

  const optInLink = whatsappLink(
    'Hi Bloom Blossom! Please share festive hamper updates and seasonal bouquet launches with me.',
    phone,
  )

  async function handleSubscribe(e: React.FormEvent) {
    e.preventDefault()
    const clean = contact.trim()
    if (!clean) return
    const channel = clean.includes('@') ? 'email' : 'whatsapp'
    setSaving(true)
    try {
      const res = await apiFetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact: clean,
          channel,
          source: 'footer',
          website,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      })
      const data = (await res.json().catch(() => null)) as { error?: string } | null
      if (!res.ok) {
        toast.error(data?.error || 'Enter a valid email or 10-digit WhatsApp number.')
        return
      }
      toast.success('Subscribed! We will share seasonal drops & hamper launches.')
      setContact('')
    } catch {
      toast.error('Could not save right now. Try messaging us on WhatsApp below.')
    } finally {
      setSaving(false)
      setTurnstileToken('')
      setTurnstileReset((n) => n + 1)
    }
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center text-center">
      <h2 className="text-lg font-medium text-foreground sm:text-xl">
        Get festive drops &amp; custom hamper ideas
      </h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Join with your email/WhatsApp or message our Thane studio directly for seasonal flower updates.
      </p>

      <form onSubmit={handleSubscribe} className="mt-4 flex w-full max-w-md flex-col gap-2 sm:flex-row">
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          className="sr-only"
        />
        <label htmlFor="newsletter-contact" className="sr-only">
          Email or 10-digit WhatsApp number
        </label>
        <input
          id="newsletter-contact"
          type="text"
          value={contact}
          onChange={(e) => setContact(e.target.value)}
          placeholder="Email or 10-digit WhatsApp number"
          className="h-10 flex-1 rounded-full border border-border bg-white px-4 text-sm text-foreground outline-none focus:border-foreground"
        />
        <button
          type="submit"
          disabled={
            saving ||
            !contact.trim() ||
            Boolean(turnstileSiteKey && !turnstileToken)
          }
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-foreground px-5 text-xs font-medium text-white transition-colors hover:bg-black/85 disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Subscribe'}
        </button>
      </form>
      <TurnstileWidget onToken={setTurnstileToken} resetCounter={turnstileReset} />

      <a
        href={optInLink}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-flex min-h-[38px] items-center justify-center gap-2 rounded-full border border-border bg-white px-5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground"
      >
        <WhatsAppIcon className="h-3.5 w-3.5 text-whatsapp" />
        Chat on WhatsApp instead
      </a>
    </div>
  )
}
