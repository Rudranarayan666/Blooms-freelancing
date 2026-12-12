'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Check, Plus, Minus, Sparkles, ShoppingBag, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import type { Product } from '@/shared/types/catalog'
import type { HamperConfig } from '@/shared/types/commerce'
import {
  buildCustomHamperLineId,
  useCart,
  type SubstitutionPreference,
} from '@/frontend/features/cart/cart-context'
import { formatPrice, isUnoptimizedImageSrc } from '@/frontend/lib/format'
import { DEFAULT_PRODUCT_IMAGE, whatsappLink } from '@/shared/config/site'
import { WhatsAppIcon } from '@/frontend/components/shared/whatsapp-icon'
import { cn } from '@/frontend/lib/utils'

export function HamperBuilderClient({
  products,
  configs = [],
  studioPhone,
}: {
  products: Product[]
  configs?: HamperConfig[]
  studioPhone?: string
}) {
  const { addItem, setGiftNote, setSubstitutionPreference, open } = useCart()
  const activeConfig = configs[0]

  const inStockProducts = useMemo(
    () => products.filter((p) => p.inStock !== false),
    [products],
  )

  const baseCandidates = useMemo(() => {
    if (activeConfig && activeConfig.baseProductSlugs.length > 0) {
      const configured = inStockProducts.filter((p) =>
        activeConfig.baseProductSlugs.includes(p.slug),
      )
      if (configured.length > 0) return configured
    }
    return inStockProducts.filter(
      (p) =>
        p.isHamperBase ||
        p.categories.some((c) => ['hamper', 'best-seller', 'real', 'chocolate', 'wedding-nikah'].includes(c)),
    )
  }, [inStockProducts, activeConfig])

  const effectiveBases = baseCandidates.length > 0 ? baseCandidates : inStockProducts
  const [selectedBaseSlug, setSelectedBaseSlug] = useState<string>(
    effectiveBases[0]?.slug ?? '',
  )
  const [addonSlugs, setAddonSlugs] = useState<Record<string, number>>({})
  const [showAllAddons, setShowAllAddons] = useState(false)
  const [recipientName, setRecipientName] = useState('')
  const [senderName, setSenderName] = useState('')
  const [message, setMessage] = useState('')
  const [subPref, setSubPref] = useState<SubstitutionPreference>('confirm-whatsapp')

  const selectedBase = effectiveBases.find((p) => p.slug === selectedBaseSlug) ?? effectiveBases[0]

  const addonCandidates = useMemo(() => {
    const allowedSet =
      activeConfig && activeConfig.allowedAddonSlugs.length > 0
        ? new Set(activeConfig.allowedAddonSlugs)
        : null
    const list = inStockProducts
      .filter((p) => {
        if (p.slug === selectedBase?.slug) return false
        if (p.isHamperAddon === false) return false
        if (allowedSet && !allowedSet.has(p.slug)) return false
        return true
      })
      .sort((a, b) => a.price - b.price)
    if (list.length > 0) return list
    return inStockProducts
      .filter((p) => p.slug !== selectedBase?.slug)
      .sort((a, b) => a.price - b.price)
  }, [inStockProducts, selectedBase?.slug, activeConfig])

  function handleSelectBase(slug: string) {
    setSelectedBaseSlug(slug)
    setAddonSlugs((prev) => {
      if (!(slug in prev)) return prev
      const next = { ...prev }
      delete next[slug]
      return next
    })
  }

  const maxAddons = activeConfig?.maxAddons ?? 5

  function toggleAddon(product: Product, delta: number) {
    const current = addonSlugs[product.slug] ?? 0
    if (delta > 0) {
      const currentTotal = Object.values(addonSlugs).reduce((sum, q) => sum + q, 0)
      if (currentTotal >= maxAddons) {
        toast.info(`Maximum ${maxAddons} add-ons allowed per gift combo.`)
        return
      }
    }
    const maxAllowed =
      typeof product.stockQuantity === 'number' && product.stockQuantity > 0
        ? Math.min(maxAddons, product.stockQuantity)
        : maxAddons
    const nextQty = Math.max(0, Math.min(maxAllowed, current + delta))
    setAddonSlugs((prev) => {
      if (nextQty === 0) {
        const rest = { ...prev }
        delete rest[product.slug]
        return rest
      }
      return { ...prev, [product.slug]: nextQty }
    })
  }

  const selectedAddons = addonCandidates
    .map((p) => ({ product: p, qty: addonSlugs[p.slug] ?? 0 }))
    .filter((entry) => entry.qty > 0)

  const basePrice = selectedBase?.price ?? 0
  const addonsSubtotal = selectedAddons.reduce(
    (sum, entry) => sum + entry.product.price * entry.qty,
    0,
  )
  const packagingFee = activeConfig?.basePackagingFee ?? 0
  const grossUnit = basePrice + addonsSubtotal + packagingFee
  const bundleDiscount =
    activeConfig && activeConfig.discountPercent > 0 && selectedAddons.length > 0
      ? Math.round((grossUnit * activeConfig.discountPercent) / 100)
      : 0
  const total = selectedBase ? Math.max(1, grossUnit - bundleDiscount) : 0

  function buildFormattedNote(): string {
    const parts: string[] = []
    if (recipientName.trim()) parts.push(`To: ${recipientName.trim()}`)
    if (message.trim()) parts.push(`Note: ${message.trim()}`)
    if (senderName.trim()) parts.push(`From: ${senderName.trim()}`)
    return parts.join(' | ')
  }

  function handleAddComboToCart() {
    if (!selectedBase) return
    const addonEntries = selectedAddons.map((entry) => ({
      slug: entry.product.slug,
      qty: entry.qty,
      name: entry.product.name,
      price: entry.product.price,
    }))
    const personalisation =
      recipientName.trim() || senderName.trim() || message.trim()
        ? {
            giftNote: message.trim(),
            recipientName: recipientName.trim(),
            senderName: senderName.trim(),
          }
        : undefined
    addItem({
      lineId: buildCustomHamperLineId({
        baseSlug: selectedBase.slug,
        hamperConfigSlug: activeConfig?.slug,
        addonSlugs: addonEntries,
        personalisation,
        substitutionPreference: subPref,
      }),
      slug: selectedBase.slug,
      name: `${selectedBase.name} (Custom Hamper)`,
      price: total,
      image: selectedBase.images[0] || DEFAULT_PRODUCT_IMAGE,
      itemType: 'custom-hamper',
      ...(activeConfig?.slug ? { hamperConfigSlug: activeConfig.slug } : {}),
      addonSlugs: addonEntries,
      packagingFee,
      bundleDiscount,
      ...(personalisation ? { personalisation } : {}),
      substitutionPreference: subPref,
    })
    const composedNote = buildFormattedNote()
    if (composedNote) setGiftNote(composedNote)
    setSubstitutionPreference(subPref)
    open()
  }

  if (!selectedBase) {
    return (
      <div className="border border-border bg-white p-8 text-center">
        <p className="text-sm text-muted-foreground">
          All items are currently restocking. Message us on WhatsApp for custom arrangements.
        </p>
      </div>
    )
  }

  const customDiscussText = `Hi Bloom Blossom! I built a gift combo: ${selectedBase.name}${
    selectedAddons.length > 0
      ? ` + ${selectedAddons.map((a) => `${a.qty}x ${a.product.name}`).join(', ')}`
      : ''
  } (${formatPrice(total)}). ${buildFormattedNote()}`

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      <div className="space-y-8 lg:col-span-8">
        {/* Step 1: Main Gift / Bouquet */}
        <section className="border border-border bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-plum">
                Step 1 · Select Centerpiece
              </span>
              <h2 className="mt-0.5 text-lg font-bold text-foreground">
                Choose your primary bouquet or hamper
              </h2>
            </div>
            <span className="text-xs text-muted-foreground">In stock only</span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {effectiveBases.map((product) => {
              const isSelected = product.slug === selectedBase.slug
              return (
                  <button
                  key={product.slug}
                  type="button"
                  onClick={() => handleSelectBase(product.slug)}
                  className={cn(
                    'flex flex-col border text-left transition-all',
                    isSelected
                      ? 'border-foreground ring-1 ring-foreground bg-blush-soft/60'
                      : 'border-border bg-white hover:border-foreground/50',
                  )}
                >
                  <div className="relative aspect-[4/4] w-full overflow-hidden bg-blush-soft">
                    <Image
                      src={product.images[0] || DEFAULT_PRODUCT_IMAGE}
                      alt={product.name}
                      fill
                      unoptimized={isUnoptimizedImageSrc(product.images[0])}
                      sizes="(max-width: 639px) 45vw, 220px"
                      className="object-cover"
                    />
                    {isSelected && (
                      <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-foreground text-white">
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="line-clamp-2 text-xs font-bold text-foreground sm:text-sm">
                      {product.name}
                    </p>
                    <p className="mt-1 text-xs font-bold text-sale sm:text-sm">
                      {formatPrice(product.price)}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* Step 2: Companion Additions */}
        <section className="border border-border bg-white p-5 sm:p-6">
          <div className="border-b border-border pb-3">
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-plum">
              Step 2 · Optional Additions
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-foreground">
              Pair with roses, chocolates, or mini gifts
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Up to {maxAddons} add-on items per hamper ({Object.values(addonSlugs).reduce((a, b) => a + b, 0)}/{maxAddons} selected)
            </p>
          </div>

          <div className="mt-4 divide-y divide-border">
            {(showAllAddons ? addonCandidates : addonCandidates.slice(0, 8)).map((product) => {
              const qty = addonSlugs[product.slug] ?? 0
              const stockNote =
                typeof product.stockQuantity === 'number' && product.stockQuantity > 0
                  ? `${product.stockQuantity} left`
                  : product.availability === 'made-to-order'
                    ? 'Made to order'
                    : 'In stock'

              return (
                <div
                  key={product.slug}
                  className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <Link
                    href={`/product/${product.slug}`}
                    className="relative h-14 w-14 shrink-0 overflow-hidden border border-border bg-blush-soft"
                  >
                    <Image
                      src={product.images[0] || DEFAULT_PRODUCT_IMAGE}
                      alt={product.name}
                      fill
                      unoptimized={isUnoptimizedImageSrc(product.images[0])}
                      sizes="56px"
                      className="object-cover"
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-foreground">{product.name}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-bold text-sale">{formatPrice(product.price)}</span> ·{' '}
                      {stockNote}
                    </p>
                  </div>

                  {qty === 0 ? (
                    <button
                      type="button"
                      onClick={() => toggleAddon(product, 1)}
                      className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-foreground px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-foreground hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  ) : (
                    <div className="inline-flex h-9 shrink-0 items-center border border-foreground bg-white">
                      <button
                        type="button"
                        aria-label={`Remove one ${product.name}`}
                        onClick={() => toggleAddon(product, -1)}
                        className="flex h-full w-8 items-center justify-center hover:bg-blush-soft"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-7 text-center text-xs font-bold tabular-nums">{qty}</span>
                      <button
                        type="button"
                        aria-label={`Add one ${product.name}`}
                        onClick={() => toggleAddon(product, 1)}
                        className="flex h-full w-8 items-center justify-center hover:bg-blush-soft"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {addonCandidates.length > 8 && (
            <div className="mt-4 border-t border-border pt-3 text-center">
              <button
                type="button"
                onClick={() => setShowAllAddons((v) => !v)}
                className="inline-flex h-9 items-center justify-center rounded-full border border-border px-5 text-xs font-medium text-foreground transition-colors hover:border-foreground"
              >
                {showAllAddons
                  ? 'Show fewer add-ons'
                  : `Show all ${addonCandidates.length} in-stock add-ons`}
              </button>
            </div>
          )}
        </section>

        {/* Step 3: Gift Note & Substitution Preference */}
        <section className="border border-border bg-white p-5 sm:p-6">
          <div className="border-b border-border pb-3">
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-plum">
              Step 3 · Personalise &amp; Approve
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-foreground">
              Write your gift card message &amp; substitution choice
            </h2>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="hamper-recipient" className="mb-1 block text-xs font-semibold text-foreground">
                Recipient Name (Optional)
              </label>
              <input
                id="hamper-recipient"
                type="text"
                maxLength={40}
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="e.g. Ayesha"
                className="h-10 w-full border border-border px-3 text-sm outline-none focus:border-foreground"
              />
            </div>
            <div>
              <label htmlFor="hamper-sender" className="mb-1 block text-xs font-semibold text-foreground">
                From Name (Optional)
              </label>
              <input
                id="hamper-sender"
                type="text"
                maxLength={40}
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="e.g. Rohan"
                className="h-10 w-full border border-border px-3 text-sm outline-none focus:border-foreground"
              />
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="hamper-message" className="mb-1 block text-xs font-semibold text-foreground">
              Gift Card Message (0–180 chars)
            </label>
            <textarea
              id="hamper-message"
              rows={3}
              maxLength={180}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your heartfelt message to be included with the arrangement..."
              className="w-full border border-border px-3 py-2 text-sm outline-none focus:border-foreground"
            />
          </div>

          {/* Live Printed Note Card Preview */}
          {(recipientName || message || senderName) && (
            <div className="mt-4 border border-blush-banner bg-gradient-to-br from-[#fdf4f7] to-[#f8dce8]/45 p-4 text-plum">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em]">
                <Sparkles className="h-3.5 w-3.5" /> Live Gift Card Preview
              </div>
              {recipientName && <p className="mt-2 text-sm font-bold">Dear {recipientName},</p>}
              {message && (
                <p className="mt-1.5 whitespace-pre-wrap text-sm italic leading-relaxed">
                  &ldquo;{message}&rdquo;
                </p>
              )}
              {senderName && <p className="mt-2 text-xs font-semibold">— {senderName}</p>}
            </div>
          )}

          {/* Curated Hamper Substitution Disclosure & Choice */}
          <div className="mt-5 border border-border bg-blush-soft p-4">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
              <div className="text-xs leading-relaxed text-foreground/85">
                <p className="font-bold text-foreground">Handmade Substitution Disclosure</p>
                <p className="mt-0.5">
                  Because blooms and artisanal wrapping papers vary seasonally, a shade or stem
                  may occasionally be substituted with equal or greater value.
                </p>
              </div>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setSubPref('confirm-whatsapp')}
                className={cn(
                  'border p-3 text-left text-xs transition-colors',
                  subPref === 'confirm-whatsapp'
                    ? 'border-foreground bg-white font-semibold text-foreground'
                    : 'border-border bg-white/60 text-muted-foreground',
                )}
              >
                Message me on WhatsApp before substituting
              </button>
              <button
                type="button"
                onClick={() => setSubPref('artist-choice')}
                className={cn(
                  'border p-3 text-left text-xs transition-colors',
                  subPref === 'artist-choice'
                    ? 'border-foreground bg-white font-semibold text-foreground'
                    : 'border-border bg-white/60 text-muted-foreground',
                )}
              >
                Trust artist&apos;s choice matching theme
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Live Sticky Summary Column */}
      <aside className="lg:col-span-4">
        <div className="sticky top-24 border border-border bg-white p-5 sm:p-6">
          <h2 className="text-lg font-bold text-foreground">Your Gift Combo Summary</h2>
          <ul className="mt-4 space-y-3 border-b border-border pb-4 text-sm">
            <li className="flex items-start justify-between gap-2">
              <span className="font-medium text-foreground">{selectedBase.name}</span>
              <span className="shrink-0 font-bold text-foreground">
                {formatPrice(selectedBase.price)}
              </span>
            </li>
            {selectedAddons.map(({ product, qty }) => (
              <li key={product.slug} className="flex items-start justify-between gap-2 text-muted-foreground">
                <span>
                  {qty} × {product.name}
                </span>
                <span className="shrink-0 font-medium text-foreground">
                  {formatPrice(product.price * qty)}
                </span>
              </li>
            ))}
            {packagingFee > 0 && (
              <li className="flex items-start justify-between gap-2 text-muted-foreground">
                <span>Luxury Hamper Packaging</span>
                <span className="shrink-0 font-medium text-foreground">
                  {formatPrice(packagingFee)}
                </span>
              </li>
            )}
            {bundleDiscount > 0 && (
              <li className="flex items-start justify-between gap-2 text-emerald-700">
                <span>Hamper Bundle Savings ({activeConfig?.discountPercent ?? 0}%)</span>
                <span className="shrink-0 font-semibold">-{formatPrice(bundleDiscount)}</span>
              </li>
            )}
          </ul>

          <div className="mt-4 flex items-baseline justify-between">
            <span className="text-sm font-medium text-foreground">Live Total</span>
            <span className="text-xl font-bold text-sale">{formatPrice(total)}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Prepaid order only. Delivery details &amp; time slot confirmed on checkout.
          </p>

          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              onClick={handleAddComboToCart}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-foreground px-6 text-sm font-medium text-white transition-colors hover:bg-black/85"
            >
              <ShoppingBag className="h-4 w-4" /> Add Gift Combo to Cart
            </button>
            <a
              href={whatsappLink(customDiscussText, studioPhone)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-border text-xs font-medium text-foreground transition-colors hover:border-foreground"
            >
              <WhatsAppIcon className="h-4 w-4 text-whatsapp" /> Discuss custom request on WhatsApp
            </a>
          </div>
        </div>
      </aside>
    </div>
  )
}
