import type { Product } from '@/shared/types/catalog'
import type { SiteSettings } from '@/shared/types/commerce'
import type { OrderItem, PaymentLedgerStatus } from '@/shared/types/order'

export type PartialPaymentQuote = {
  featureEnabled: boolean
  eligible: boolean
  totalAmount: number
  minOnlinePayable: number
  maxOnlinePayable: number
  selectedOnlinePayable: number
  remainingBalance: number
  itemSnapshots: OrderItem[]
}

/**
 * Pure Change-Request calculator for mixed carts (CR #1, OFF unless
 * `SiteSettings.partialPaymentEnabled === true` AND at least one line allows partial payment).
 *
 * - Discounts are applied proportionally to product lines before computing minimum upfront %.
 * - Products with `partialPaymentEnabled !== true` require 100% upfront payment.
 * - Customer-supplied `requestedOnlineAmount` is strictly clamped to [minOnlinePayable, totalAmount].
 * - Note: Delivery fee defaults to upfront collection unless an explicit delivery-at-handover
 *   rule is approved in commercial CR sign-off (`DOCUMENTED_DELIVERY_POLICY`).
 */
export function calculateMixedCartPartialPayment(params: {
  items: OrderItem[]
  subtotal: number
  discountAmount: number
  shippingFee: number
  totalAmount: number
  catalogBySlug: Map<string, Product>
  settings: Pick<SiteSettings, 'partialPaymentEnabled'>
  requestedOnlineAmount?: number
}): PartialPaymentQuote {
  const { items, subtotal, discountAmount, shippingFee, totalAmount, catalogBySlug, settings } =
    params

  if (!settings.partialPaymentEnabled) {
    return {
      featureEnabled: false,
      eligible: false,
      totalAmount,
      minOnlinePayable: totalAmount,
      maxOnlinePayable: totalAmount,
      selectedOnlinePayable: totalAmount,
      remainingBalance: 0,
      itemSnapshots: items.map((it) => ({ ...it, partialPaymentAllowed: false })),
    }
  }

  let minProductAdvance = 0
  let anyPartialLine = false

  const itemSnapshots: OrderItem[] = items.map((it) => {
    const product = catalogBySlug.get(it.slug)
    const lineGross = it.price * it.quantity
    const discountShare =
      subtotal > 0 ? Math.round((lineGross / subtotal) * Math.max(0, discountAmount)) : 0
    const lineNet = Math.max(0, lineGross - discountShare)

    const partialAllowed =
      it.itemType !== 'custom-hamper' && Boolean(product?.partialPaymentEnabled)
    const minPercent = partialAllowed
      ? Math.min(100, Math.max(10, Math.round(product?.minAdvancePercent ?? 50)))
      : 100

    if (partialAllowed && minPercent < 100) {
      anyPartialLine = true
      minProductAdvance += Math.ceil((lineNet * minPercent) / 100)
    } else {
      minProductAdvance += lineNet
    }

    return {
      ...it,
      partialPaymentAllowed: partialAllowed,
      minAdvancePercent: minPercent,
    }
  })

  if (!anyPartialLine) {
    return {
      featureEnabled: true,
      eligible: false,
      totalAmount,
      minOnlinePayable: totalAmount,
      maxOnlinePayable: totalAmount,
      selectedOnlinePayable: totalAmount,
      remainingBalance: 0,
      itemSnapshots,
    }
  }

  // Delivery fee added once upfront safely within [0, totalAmount]
  const minOnlinePayable = Math.min(totalAmount, Math.max(1, minProductAdvance + shippingFee))
  const requested =
    typeof params.requestedOnlineAmount === 'number' &&
    Number.isFinite(params.requestedOnlineAmount)
      ? Math.round(params.requestedOnlineAmount)
      : minOnlinePayable
  const selectedOnlinePayable = Math.min(totalAmount, Math.max(minOnlinePayable, requested))
  const remainingBalance = Math.max(0, totalAmount - selectedOnlinePayable)

  return {
    featureEnabled: true,
    eligible: remainingBalance > 0,
    totalAmount,
    minOnlinePayable,
    maxOnlinePayable: totalAmount,
    selectedOnlinePayable,
    remainingBalance,
    itemSnapshots,
  }
}

export function deriveLedgerStatus(
  totalAmount: number,
  collectedTotal: number,
): PaymentLedgerStatus {
  if (collectedTotal <= 0) return 'UNPAID'
  if (collectedTotal >= totalAmount) return 'PAID'
  return 'PARTIALLY_PAID'
}
