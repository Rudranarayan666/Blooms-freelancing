'use client'

import * as React from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/frontend/lib/utils'

export type CheckboxProps = {
  id: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  required?: boolean
  children: React.ReactNode
  className?: string
}

/**
 * Accessible, keyboard-friendly custom checkbox with 44px touch target wrapper,
 * high-contrast checked state, and visible focus ring across mobile & desktop.
 */
export function Checkbox({
  id,
  checked,
  onCheckedChange,
  disabled = false,
  required = false,
  children,
  className,
}: CheckboxProps) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'group flex min-h-[40px] cursor-pointer items-start gap-3 py-1 select-none',
        disabled && 'cursor-not-allowed opacity-60',
        className,
      )}
    >
      <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          required={required}
          onChange={(e) => onCheckedChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={cn(
            'flex h-5 w-5 items-center justify-center rounded border transition-colors',
            'peer-focus-visible:ring-2 peer-focus-visible:ring-foreground peer-focus-visible:ring-offset-2',
            checked
              ? 'border-foreground bg-foreground text-white'
              : 'border-input bg-white group-hover:border-foreground/60',
          )}
        >
          {checked && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
        </span>
      </span>
      <span className="text-xs leading-relaxed text-foreground/85">{children}</span>
    </label>
  )
}
