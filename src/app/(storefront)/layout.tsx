import type { ReactNode } from 'react'
import { Flower2, Phone } from 'lucide-react'
import { getLiveSiteSettings } from '@/backend/catalog/pricing-service'
import { whatsappLink } from '@/shared/config/site'

export const dynamic = 'force-dynamic'

export default async function StorefrontLayout({ children }: { children: ReactNode }) {
  const settings = await getLiveSiteSettings()

  if (settings.storeMode === 'MAINTENANCE_MODE') {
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
            {settings.maintenanceMessage ||
              "We're preparing fresh studio updates. Existing orders and scheduled deliveries continue as normal."}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <a
              href={whatsappLink('Hi Bloom Blossom, I have a question regarding an order.', settings.contactPhone)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black/85"
            >
              Contact Studio on WhatsApp
            </a>
            <a
              href={`tel:+91${settings.contactPhone.replace(/\D/g, '').slice(-10)}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-blush-soft"
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
              +91 {settings.contactPhone}
            </a>
          </div>
          <p className="mt-5 text-[11px] text-muted-foreground">
            Need existing order updates? Email {settings.contactEmail}
          </p>
        </div>
      </main>
    )
  }

  return <>{children}</>
}
