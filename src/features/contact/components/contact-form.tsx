'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { WhatsAppIcon } from '@/components/shared/whatsapp-icon'
import { whatsappLink } from '@/config/site'

export function ContactForm({ studioPhone }: { studioPhone?: string }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const composed = `Hi Bloom Blossom! My name is ${name.trim() || '—'} (${
      phone.trim() || 'no phone provided'
    }). ${message.trim() || "I'd like to know more about your gifts."}`
    toast.success('Opening WhatsApp so our studio can reply right away.')
    window.open(whatsappLink(composed, studioPhone), '_blank', 'noopener,noreferrer')
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="name" className="text-xs font-semibold uppercase tracking-wide text-foreground">
          Name *
        </label>
        <input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          className="h-11 border border-border bg-white px-3.5 text-sm text-foreground outline-none transition-colors focus:border-foreground"
          placeholder="Your full name"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="phone" className="text-xs font-semibold uppercase tracking-wide text-foreground">
          Phone Number *
        </label>
        <input
          id="phone"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          className="h-11 border border-border bg-white px-3.5 text-sm text-foreground outline-none transition-colors focus:border-foreground"
          placeholder="e.g. 98765 43210"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="message" className="text-xs font-semibold uppercase tracking-wide text-foreground">
          Your Message
        </label>
        <textarea
          id="message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={4}
          className="border border-border bg-white px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-foreground"
          placeholder="Tell us the occasion, preferred bouquet colours, or delivery area..."
        />
      </div>
      <button
        type="submit"
        className="flex h-11 items-center justify-center gap-2 rounded-full bg-whatsapp px-6 text-sm font-medium text-white transition-transform hover:scale-[1.01]"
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
