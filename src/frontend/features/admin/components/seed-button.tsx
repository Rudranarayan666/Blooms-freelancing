'use client'

import { useTransition } from 'react'
import { Database, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { runSeed } from '@/app/admin/dashboard/actions'

export function SeedButton() {
  const [pending, startTransition] = useTransition()

  function onClick() {
    startTransition(async () => {
      const res = await runSeed()
      if (res.ok) toast.success(res.message)
      else toast.error(res.message)
    })
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-60"
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
      Seed catalogue to database
    </button>
  )
}
