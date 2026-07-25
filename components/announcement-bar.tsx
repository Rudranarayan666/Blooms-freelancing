export function AnnouncementBar({ text }: { text: string }) {
  if (!text) return null
  return (
    <div className="bg-brand px-4 py-2 text-center text-xs font-medium text-primary-foreground sm:text-sm">
      {text}
    </div>
  )
}
