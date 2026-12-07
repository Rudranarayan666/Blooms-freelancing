'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, RotateCcw, Sparkles } from 'lucide-react'
import type { Product } from '@/shared/types/catalog'
import {
  BUDGETS,
  OCCASIONS,
  RECIPIENTS,
  rankGiftMatches,
  type BudgetId,
  type OccasionId,
  type RecipientId,
} from '../discovery-config'
import { ProductCard } from './product-card'
import { cn } from '@/frontend/lib/utils'

export function GiftFinderClient({ products }: { products: Product[] }) {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [occasion, setOccasion] = useState<OccasionId>('birthday')
  const [recipient, setRecipient] = useState<RecipientId>('her')
  const [budget, setBudget] = useState<BudgetId>('any')

  const matches = useMemo(
    () => rankGiftMatches(products, occasion, recipient, budget),
    [products, occasion, recipient, budget],
  )

  const activeOccasion = OCCASIONS.find((o) => o.id === occasion)

  return (
    <div className="space-y-8">
      {/* Compact 3-Step Interactive Picker */}
      <div className="border border-border bg-white p-5 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-plum">
            <Sparkles className="h-4 w-4" />
            Step {step} of 3
          </div>
          <div className="flex gap-2">
            {[1, 2, 3].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStep(s as 1 | 2 | 3)}
                className={cn(
                  'h-8 rounded-full border px-3 text-xs font-medium transition-colors',
                  step === s
                    ? 'border-foreground bg-foreground text-white'
                    : 'border-border bg-white text-muted-foreground hover:border-foreground hover:text-foreground',
                )}
              >
                {s === 1 ? 'Occasion' : s === 2 ? 'Recipient' : 'Budget'}
              </button>
            ))}
          </div>
        </div>

        {step === 1 && (
          <div className="pt-5">
            <h2 className="text-lg font-bold text-foreground sm:text-xl">
              What is the occasion?
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {OCCASIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOccasion(item.id)
                    setStep(2)
                  }}
                  className={cn(
                    'flex flex-col items-start border p-4 text-left transition-colors',
                    occasion === item.id
                      ? 'border-foreground bg-blush-soft'
                      : 'border-border bg-white hover:border-foreground/50',
                  )}
                >
                  <span className="text-sm font-bold text-foreground">{item.label}</span>
                  <span className="mt-1 text-xs text-muted-foreground">{item.subtitle}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="pt-5">
            <h2 className="text-lg font-bold text-foreground sm:text-xl">
              Who is the gift for?
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {RECIPIENTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setRecipient(item.id)
                    setStep(3)
                  }}
                  className={cn(
                    'flex min-h-[56px] items-center justify-center border p-4 text-center text-sm font-bold transition-colors',
                    recipient === item.id
                      ? 'border-foreground bg-blush-soft text-plum'
                      : 'border-border bg-white text-foreground hover:border-foreground/50',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="pt-5">
            <h2 className="text-lg font-bold text-foreground sm:text-xl">
              What is your comfortable budget?
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {BUDGETS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setBudget(item.id)}
                  className={cn(
                    'flex min-h-[56px] items-center justify-center border p-4 text-center text-sm font-bold transition-colors',
                    budget === item.id
                      ? 'border-foreground bg-foreground text-white'
                      : 'border-border bg-white text-foreground hover:border-foreground/50',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4 text-xs text-muted-foreground">
          <span>
            Showing matches for <strong className="text-foreground">{activeOccasion?.label}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              setStep(1)
              setOccasion('birthday')
              setRecipient('her')
              setBudget('any')
            }}
            className="inline-flex items-center gap-1.5 font-medium text-foreground hover:underline"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Start over
          </button>
        </div>
      </div>

      {/* Live Matching Results */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-normal tracking-tight text-foreground sm:text-2xl">
            Recommended gifts ({matches.length})
          </h2>
          <Link
            href="/build-hamper"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-plum underline underline-offset-4 hover:text-sale"
          >
            Or build a custom gift combo <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {matches.length > 0 ? (
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3 lg:grid-cols-4">
            {matches.map((product, i) => (
              <ProductCard key={product.slug} product={product} index={i} />
            ))}
          </div>
        ) : (
          <div className="mt-5 border border-border bg-white p-8 text-center">
            <p className="text-sm text-foreground/85">
              No in-stock combinations sit inside that exact budget filter right now.
            </p>
            <button
              type="button"
              onClick={() => setBudget('any')}
              className="mt-4 rounded-full bg-foreground px-6 py-2 text-xs font-medium text-white"
            >
              Show all prices for {activeOccasion?.label}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
