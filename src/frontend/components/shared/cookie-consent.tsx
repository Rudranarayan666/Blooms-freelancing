'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import Script from 'next/script'
import { Cookie, X } from 'lucide-react'

type ConsentSnapshot = 'accepted' | 'essential' | 'unset' | 'server'

const STORAGE_KEY = 'bb-cookie-consent'
const CONSENT_EVENT = 'bb-cookie-consent-change'
const OPEN_EVENT = 'bb-open-cookie-banner'

export function openCookiePreferences() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(OPEN_EVENT))
  }
}

function readConsentSnapshot(): ConsentSnapshot {
  if (typeof window === 'undefined') return 'server'
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'accepted' || saved === 'essential') return saved
    return 'unset'
  } catch {
    return 'unset'
  }
}

function subscribeConsent(cb: () => void) {
  window.addEventListener('storage', cb)
  window.addEventListener(CONSENT_EVENT, cb)
  return () => {
    window.removeEventListener('storage', cb)
    window.removeEventListener(CONSENT_EVENT, cb)
  }
}

/**
 * Consent-gated cookie banner and Cloudflare Web Analytics loader.
 * Never loads optional analytics scripts before explicit user consent.
 */
export function CookieConsentManager() {
  const consent = useSyncExternalStore(
    subscribeConsent,
    readConsentSnapshot,
    () => 'server' as ConsentSnapshot,
  )
  const [forceOpen, setForceOpen] = useState(false)

  useEffect(() => {
    const handleOpen = () => setForceOpen(true)
    window.addEventListener(OPEN_EVENT, handleOpen)
    return () => window.removeEventListener(OPEN_EVENT, handleOpen)
  }, [])

  useEffect(() => {
    if (!forceOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setForceOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [forceOpen])

  function choose(value: 'accepted' | 'essential') {
    setForceOpen(false)
    try {
      localStorage.setItem(STORAGE_KEY, value)
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event(CONSENT_EVENT))
  }

  const cfBeaconToken = process.env.NEXT_PUBLIC_CLOUDFLARE_BEACON_TOKEN?.trim()
  const showBanner = consent === 'unset' || (consent !== 'server' && forceOpen)

  return (
    <>
      {consent === 'accepted' && cfBeaconToken && (
        <Script
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon={JSON.stringify({ token: cfBeaconToken })}
          strategy="afterInteractive"
        />
      )}

      {showBanner && (
        <aside
          role="dialog"
          aria-modal="false"
          aria-label="Cookie consent and privacy preferences"
          className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-2xl border border-border bg-white p-4 shadow-soft-lg sm:bottom-5 sm:p-5 animate-in fade-in slide-in-from-bottom-4 duration-200"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blush-soft text-plum">
                <Cookie className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="text-xs leading-relaxed text-foreground/85 sm:text-sm">
                <p className="font-bold text-foreground">Your Privacy &amp; Cookies</p>
                <p className="mt-1 text-muted-foreground">
                  We use essential cookies and browser storage to keep your cart, wishlist, and
                  OTP login working. Optional traffic measurement only loads if you choose{' '}
                  <strong className="text-foreground">Accept All</strong>. See our{' '}
                  <Link href="/policies/cookie-policy" className="font-medium text-plum underline">
                    Cookie Policy
                  </Link>{' '}
                  and{' '}
                  <Link href="/policies/privacy-policy" className="font-medium text-plum underline">
                    Privacy Policy
                  </Link>
                  .
                </p>
              </div>
            </div>
            {consent !== 'unset' && (
              <button
                type="button"
                onClick={() => setForceOpen(false)}
                aria-label="Close cookie preferences"
                className="rounded-full p-1 text-muted-foreground hover:bg-blush-soft hover:text-foreground focus-visible:outline-2 focus-visible:outline-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => choose('essential')}
              className="min-h-[40px] rounded-full border border-foreground bg-white px-4 py-2 text-xs font-medium text-foreground transition-colors hover:bg-blush-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Essential Only
            </button>
            <button
              type="button"
              onClick={() => choose('accepted')}
              className="min-h-[40px] rounded-full bg-foreground px-5 py-2 text-xs font-medium text-white transition-colors hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            >
              Accept All
            </button>
          </div>
        </aside>
      )}
    </>
  )
}
