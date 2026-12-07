'use client'

import { Share2 } from 'lucide-react'
import { toast } from 'sonner'

export function ShareProductButton({ title }: { title: string }) {
  async function handleShare() {
    const url = typeof window !== 'undefined' ? window.location.href : ''
    if (!url) return
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url })
        return
      } catch {
        // user cancelled or unsupported — fall back to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Product link copied!')
    } catch {
      toast.error('Could not copy link.')
    }
  }

  return (
    <button
      type="button"
      onClick={handleShare}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
    >
      <Share2 className="h-3.5 w-3.5" strokeWidth={1.6} />
      Share product
    </button>
  )
}
