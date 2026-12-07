'use client'

import { useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Checkbox } from '@/frontend/components/ui/checkbox'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { whatsappLink } from '@/shared/config/site'

export function ContactForm({ studioPhone }: { studioPhone?: string }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')
  const [agreedPrivacy, setAgreedPrivacy] = useState(true)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!agreedPrivacy) {
      toast.error('Please accept the Privacy Policy consent to send your inquiry.')
      return
    }
    const composed = `Hi Bloom Blossom! My name is ${name.trim() || '—'} (${
      phone.trim() || 'no phone provided'
    }). ${message.trim() || "I'd like to know more about your gifts."}`
    toast.success('Opening WhatsApp so our studio can reply right away.')
    window.open(whatsappLink(composed, studioPhone), '_blank', 'noopener,noreferrer')
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
          Your Message
        </label>
        <textarea
          id="contact-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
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
      <button
        type="submit"
        disabled={!agreedPrivacy}
        className="flex h-11 items-center justify-center gap-2 rounded-full bg-whatsapp px-6 text-sm font-medium text-white transition-colors hover:bg-[#0e7367] disabled:opacity-50"
      >
        <WhatsAppIcon className="h-4 w-4" />
        Send Inquiry on WhatsApp
      </button>
      <p className="text-center text-xs text-muted-foreground">
        Opens a pre-filled WhatsApp chat directly with our Thane studio.
      </p>
    </form>
  )
}
