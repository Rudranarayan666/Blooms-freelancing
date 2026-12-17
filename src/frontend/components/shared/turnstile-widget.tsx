'use client'

import { useEffect, useRef } from 'react'

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string
          callback?: (token: string) => void
          'expired-callback'?: () => void
          'error-callback'?: () => void
          theme?: 'light' | 'dark' | 'auto'
        },
      ) => string
      reset: (widgetId?: string) => void
      remove: (widgetId: string) => void
    }
  }
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-script'

export const turnstileSiteKey =
  typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || '' : ''

export function TurnstileWidget({
  onToken,
  resetCounter = 0,
}: {
  onToken: (token: string) => void
  resetCounter?: number
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const widgetIdRef = useRef<string | null>(null)
  const callbackRef = useRef(onToken)

  useEffect(() => {
    callbackRef.current = onToken
  }, [onToken])

  useEffect(() => {
    if (!turnstileSiteKey || !containerRef.current) return
    let mounted = true

    function renderWidget() {
      if (!mounted || !containerRef.current || !window.turnstile) return
      if (widgetIdRef.current) {
        try {
          window.turnstile.remove(widgetIdRef.current)
        } catch {
          // ignore cleanup failure
        }
        widgetIdRef.current = null
      }
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: turnstileSiteKey,
        theme: 'light',
        callback: (token: string) => callbackRef.current(token),
        'expired-callback': () => callbackRef.current(''),
        'error-callback': () => callbackRef.current(''),
      })
    }

    if (window.turnstile) {
      renderWidget()
    } else {
      let script = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null
      if (!script) {
        script = document.createElement('script')
        script.id = TURNSTILE_SCRIPT_ID
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        script.async = true
        script.defer = true
        document.head.appendChild(script)
      }
      script.addEventListener('load', renderWidget)
      return () => {
        mounted = false
        script?.removeEventListener('load', renderWidget)
        if (widgetIdRef.current && window.turnstile) {
          try {
            window.turnstile.remove(widgetIdRef.current)
          } catch {
            // ignore cleanup failure
          }
          widgetIdRef.current = null
        }
      }
    }

    return () => {
      mounted = false
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current)
        } catch {
          // ignore cleanup failure
        }
        widgetIdRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (resetCounter > 0 && widgetIdRef.current && window.turnstile) {
      callbackRef.current('')
      try {
        window.turnstile.reset(widgetIdRef.current)
      } catch {
        // ignore reset failure
      }
    }
  }, [resetCounter])

  if (!turnstileSiteKey) return null

  return (
    <div className="min-h-[65px] flex items-center justify-center">
      <div ref={containerRef} />
    </div>
  )
}
