"use client"

import { useState } from "react"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"

const rows = [
  { id: "wa-float", label: "Show floating WhatsApp button", defaultOn: true },
  { id: "best-sellers", label: "Feature Best Sellers on homepage", defaultOn: true },
  { id: "testimonials", label: "Show customer testimonials", defaultOn: true },
]

export function SettingsToggles() {
  const [state, setState] = useState<Record<string, boolean>>(
    Object.fromEntries(rows.map((r) => [r.id, r.defaultOn])),
  )

  return (
    <div className="mt-4 flex flex-col divide-y divide-border">
      {rows.map((r) => (
        <div key={r.id} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
          <Label htmlFor={r.id} className="cursor-pointer text-sm font-normal text-foreground">
            {r.label}
          </Label>
          <Switch
            id={r.id}
            checked={state[r.id]}
            onCheckedChange={(v) => setState((s) => ({ ...s, [r.id]: v }))}
          />
        </div>
      ))}
    </div>
  )
}
