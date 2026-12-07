'use client'

import { openCookiePreferences } from '@/frontend/components/shared/cookie-consent'

export function CookiePreferencesButton() {
  return (
    <button
      type="button"
      onClick={openCookiePreferences}
      className="hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
    >
      Cookie Preferences
    </button>
  )
}
