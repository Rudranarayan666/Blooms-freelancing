'use client'

import Link from 'next/link'
import { useEffect } from 'react'

export default function StoreError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[storefront-error]', error)
  }, [error])

  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center bg-blush/40 px-4 text-center">
      <span className="text-xs font-bold uppercase tracking-[0.14em] text-plum">
        SOMETHING WENT WRONG
      </span>
      <h1 className="mt-2 text-2xl font-normal tracking-tight text-foreground sm:text-3xl">
        We hit a snag loading this page
      </h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Please try refreshing once. If the issue persists, head back to the storefront.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-full bg-foreground px-6 py-2.5 text-sm font-medium text-white"
        >
          Try again
        </button>
        <Link
          href="/"
          className="rounded-full border border-foreground bg-white px-6 py-2.5 text-sm font-medium text-foreground"
        >
          Back to Home
        </Link>
      </div>
    </div>
  )
}
