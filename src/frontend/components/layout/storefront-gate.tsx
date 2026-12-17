'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { Flower2, Phone } from 'lucide-react'
import { apiFetch } from '@/frontend/lib/api-client'
import { site, whatsappLink } from '@/shared/config/site'
import type { StoreMode } from '@/shared/types/commerce'

type StoreStatusState = {
  storeMode: StoreMode
  maintenanceMessage: string
  contactPhone: string
  contactEmail: string
}

export function StorefrontGate({
  initialStoreMode = 'NORMAL',
  initialMaintenanceMessage = '',
  initialPhone = site.phone,
  initialEmail = site.email,
  children,
}: {
  initialStoreMode?: StoreMode
  initialMaintenanceMessage?: string
  initialPhone?: string
  initialEmail?: string
  children: ReactNode
}) {
  const [status, setStatus] = useState<StoreStatusState>({
    storeMode: initialStoreMode,
    maintenanceMessage: initialMaintenanceMessage,
    contactPhone: initialPhone,
    contactEmail: initialEmail,
  })

  useEffect(() => {
    let active = true
    apiFetch('/api/store-status')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (data: {
          storeMode?: StoreMode
          maintenanceMessage?: string
          contactPhone?: string
          contactEmail?: string
        } | null) => {
          if (!active || !data) return
          setStatus((prev) => ({
            storeMode: data.storeMode ?? prev.storeMode,
            maintenanceMessage: data.maintenanceMessage ?? prev.maintenanceMessage,
            contactPhone: data.contactPhone || prev.contactPhone,
            contactEmail: data.contactEmail || prev.contactEmail,
          }))
        },
      )
      .catch(() => null)
    return () => {
      active = false
    }
  }, [])

  if (status.storeMode === 'MAINTENANCE_MODE') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-blush px-6 py-16 text-center text-foreground">
        <div className="w-full max-w-lg rounded-2xl border border-border bg-white p-8 shadow-soft-lg">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blush-soft text-plum">
            <Flower2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-plum">
            Bloom Blossom Studio
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            We&apos;ll be right back
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {status.maintenanceMessage ||
              "We're preparing fresh studio updates. Existing orders and scheduled deliveries continue as normal."}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <a
              href={whatsappLink(
                'Hi Bloom Blossom, I have a question regarding an order.',
                status.contactPhone,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black/85"
            >
              Contact Studio on WhatsApp
            </a>
            <a
              href={`tel:+91${status.contactPhone.replace(/\D/g, '').slice(-10)}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-blush-soft"
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
              +91 {status.contactPhone}
            </a>
          </div>
          <p className="mt-5 text-[11px] text-muted-foreground">
            Need existing order updates? Email {status.contactEmail}
          </p>
        </div>
      </main>
    )
  }

  return <>{children}</>
}
