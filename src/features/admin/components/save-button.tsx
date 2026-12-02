"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Save } from "lucide-react"

/**
 * Utilitarian "Save Changes" control used across the admin shell. This is a
 * front-end scaffold: it simulates a save and shows the success toast. Wire it
 * to real persistence (DB / API) when the backend is added.
 */
export function SaveButton({ label = "Save Changes" }: { label?: string }) {
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    setSaving(true)
    await new Promise((r) => setTimeout(r, 600))
    setSaving(false)
    toast.success("Changes saved successfully.")
  }

  return (
    <button
      type="button"
      onClick={handleSave}
      disabled={saving}
      className="inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      <Save className="h-4 w-4" aria-hidden />
      {saving ? "Saving..." : label}
    </button>
  )
}
