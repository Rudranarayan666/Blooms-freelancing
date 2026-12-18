'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/frontend/lib/api-client'
import { Checkbox } from '@/frontend/components/ui/checkbox'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import {
  TurnstileWidget,
  turnstileSiteKey,
} from '@/frontend/components/shared/turnstile-widget'
import { whatsappLink } from '@/shared/config/site'

export function ContactForm({ studioPhone }: { studioPhone?: string }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [agreedPrivacy, setAgreedPrivacy] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileReset, setTurnstileReset] = useState(0)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!agreedPrivacy) {
      toast.error('Please accept the Privacy Policy consent to send your inquiry.')
      return
    }
    const cleanName = name.trim()
    const cleanPhone = phone.trim()
    const cleanMsg = message.trim()
    if (cleanName.length < 2) {
      toast.error('Please enter your name (at least 2 characters).')
      return
    }
    if (cleanPhone.replace(/\D/g, '').length < 10) {
      toast.error('Please enter a valid 10-digit WhatsApp or phone number.')
      return
    }
    if (cleanMsg.length < 5) {
      toast.error('Please share a short message about what you are looking for.')
      return
    }
    const fallbackUrl = whatsappLink(
      `Hi Bloom Blossom! My name is ${cleanName} (${cleanPhone}). ${cleanMsg}`,
      studioPhone,
    )

    setSubmitting(true)
    try {
      const res = await apiFetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          phone: phone.trim(),
          message: cleanMsg,
          channel: 'whatsapp',
          website,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      })
      const data = (await res.json().catch(() => null)) as { whatsappUrl?: string; error?: string } | null
      if (!res.ok) {
        toast.error(data?.error || 'Could not submit inquiry right now. Please check your details.')
        return
      }
      toast.success('Inquiry saved! Opening WhatsApp so our studio can reply right away.')
      window.open(data?.whatsappUrl || fallbackUrl, '_blank', 'noopener,noreferrer')
    } catch {
      toast.success('Opening WhatsApp so our studio can reply right away.')
      window.open(fallbackUrl, '_blank', 'noopener,noreferrer')
    } finally {
      setSubmitting(false)
      setTurnstileToken('')
      setTurnstileReset((n) => n + 1)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="sr-only" aria-hidden="true">
        <label htmlFor="contact-website">Leave empty</label>
        <input
          id="contact-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contact-name" className="text-xs font-semibold uppercase tracking-wide text-foreground">
          Name *
        </label>
        <input
          id="contact-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          autoComplete="name"
          className="h-11 border border-border bg-white px-3.5 text-sm text-foreground outline-none transition-colors focus:border-foreground"
          placeholder="Your full name"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contact-phone" className="text-xs font-semibold uppercase tracking-wide text-foreground">
          Phone Number *
        </label>
        <input
          id="contact-phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          className="h-11 border border-border bg-white px-3.5 text-sm text-foreground outline-none transition-colors focus:border-foreground"
          placeholder="e.g. 98765 43210"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="contact-message" className="text-xs font-semibold uppercase tracking-wide text-foreground">
          Your Message *
        </label>
        <textarea
          id="contact-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
          minLength={5}
          rows={4}
          className="border border-border bg-white px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-foreground"
          placeholder="Tell us the occasion, preferred bouquet colours, or delivery area..."
        />
      </div>
      <Checkbox id="contact-consent" checked={agreedPrivacy} onCheckedChange={setAgreedPrivacy}>
        I agree to share this inquiry on WhatsApp under the{' '}
        <Link href="/policies/privacy-policy" className="font-medium text-plum underline">
          Privacy Policy
        </Link>
        .
      </Checkbox>
      <TurnstileWidget onToken={setTurnstileToken} resetCounter={turnstileReset} />
      <button
        type="submit"
        disabled={
          !agreedPrivacy ||
          submitting ||
          Boolean(turnstileSiteKey && !turnstileToken)
        }
        className="flex h-11 items-center justify-center gap-2 rounded-full bg-whatsapp px-6 text-sm font-medium text-white transition-colors hover:bg-[#0e7367] disabled:opacity-50"
      >
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <WhatsAppIcon className="h-4 w-4" />}
        Send Inquiry on WhatsApp
      </button>
      <p className="text-center text-xs text-muted-foreground">
        Opens a pre-filled WhatsApp chat directly with our Thane studio.
      </p>
    </form>
  )
}
