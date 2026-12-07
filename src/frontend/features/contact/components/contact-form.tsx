'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { whatsappLink } from '@/shared/config/site'

export function ContactForm() {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const composed = `Hi Bloom Blossom! My name is ${name || '—'} (${
      phone || 'no phone provided'
    }). ${message || "I'd like to know more about your gifts."}`
    toast.success('Opening WhatsApp so we can reply right away.')
    window.open(whatsappLink(composed), '_blank', 'noopener,noreferrer')
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="name" className="text-sm font-medium text-foreground">
          Name
        </label>
        <input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          className="rounded-xl border border-border bg-card px-4 py-3 text-base outline-none transition-colors focus:border-brand"
          placeholder="Your name"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="phone" className="text-sm font-medium text-foreground">
          Phone Number
        </label>
        <input
          id="phone"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          className="rounded-xl border border-border bg-card px-4 py-3 text-base outline-none transition-colors focus:border-brand"
          placeholder="e.g. 98765 43210"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="message" className="text-sm font-medium text-foreground">
          Your Message
        </label>
        <textarea
          id="message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={4}
          className="rounded-xl border border-border bg-card px-4 py-3 text-base outline-none transition-colors focus:border-brand"
          placeholder="Tell us what you're looking for..."
        />
      </div>
      <button
        type="submit"
        className="flex items-center justify-center gap-2 rounded-full bg-cta px-6 py-3.5 text-base font-medium text-white shadow-soft transition-colors hover:bg-cta-hover"
      >
        <WhatsAppIcon className="h-5 w-5" />
        Send Message
      </button>
      <p className="text-center text-xs text-muted-foreground">
        For fastest response, message us directly on WhatsApp.
      </p>
    </form>
  )
}
