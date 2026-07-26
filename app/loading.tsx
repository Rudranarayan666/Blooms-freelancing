import { Loader2 } from 'lucide-react'

export default function Loading() {
  return (
    <div className="flex h-[60vh] w-full flex-col items-center justify-center gap-4 text-primary">
      <Loader2 className="h-8 w-8 animate-spin" />
      <p className="animate-pulse text-sm font-medium text-muted-foreground">Loading...</p>
    </div>
  )
}
