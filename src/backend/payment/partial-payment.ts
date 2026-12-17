import type { Product } from '@/shared/types/catalog'
import type { SiteSettings } from '@/shared/types/commerce'
import type { OrderItem, PaymentLedgerStatus } from '@/shared/types/order'

export type PartialPaymentQuote = {
  featureEnabled: boolean
  eligible: boolean
  /** Order total. Includes the balance-at-delivery fee when partial payment applies. */
  totalAmount: number
  /**
   * Admin-configured fee (₹) that applies when the customer pays part now and the rest at
   * delivery on this cart. It is 0 when partial payment is not possible. The fee is added to
   * `totalAmount` and `remainingBalance` only when partial payment is actually used.
   */
  partialPaymentFee: number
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
 * - Customer-supplied `requestedOnlineAmount` is strictly clamped to [minOnlinePayable, maxOnlinePayable].
 * - `paymentChoice: 'full'` forces full payment now (nothing due at delivery). When omitted
 *   the calculator keeps its legacy behaviour (defaults to the minimum eligible advance).
 * - When `paymentChoice: 'full'` is used on an eligible cart, `minOnlinePayable` still reports
 *   the minimum advance so the UI can show the partial option.
 * - `partialPaymentFee` (admin setting) is added only when partial payment is actually used.
 *   It is part of the balance due at delivery, not part of the online advance.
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
  settings: Pick<SiteSettings, 'partialPaymentEnabled'> & {
    partialPaymentMinAdvance?: number
    partialPaymentFee?: number
  }
  requestedOnlineAmount?: number
  paymentChoice?: 'full' | 'partial'
}): PartialPaymentQuote {
  const { items, subtotal, discountAmount, shippingFee, totalAmount, catalogBySlug, settings } =
    params

  if (!settings.partialPaymentEnabled) {
    return {
      featureEnabled: false,
      eligible: false,
      totalAmount,
      partialPaymentFee: 0,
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
      partialPaymentFee: 0,
      minOnlinePayable: totalAmount,
      maxOnlinePayable: totalAmount,
      selectedOnlinePayable: totalAmount,
      remainingBalance: 0,
      itemSnapshots,
    }
  }

  // Delivery fee is added once upfront. A configured fixed minimum advance (₹)
  // also acts as a floor. If the floor is not below the order total, the order
  // is not eligible for partial payment and must be paid in full.
  const configuredFloor = params.settings.partialPaymentMinAdvance
  const fixedFloor =
    typeof configuredFloor === 'number' && Number.isFinite(configuredFloor) && configuredFloor > 0
      ? Math.round(configuredFloor)
      : 0
  const minOnlinePayable = Math.min(
    totalAmount,
    Math.max(1, minProductAdvance + shippingFee, fixedFloor),
  )

  const configuredFee = params.settings.partialPaymentFee
  const feeValue =
    typeof configuredFee === 'number' && Number.isFinite(configuredFee) && configuredFee > 0
      ? Math.round(configuredFee)
      : 0
  const feeForPartialOption = minOnlinePayable < totalAmount ? feeValue : 0

  if (params.paymentChoice === 'full') {
    return {
      featureEnabled: true,
      eligible: false,
      totalAmount,
      partialPaymentFee: feeForPartialOption,
      minOnlinePayable,
      maxOnlinePayable: totalAmount,
      selectedOnlinePayable: totalAmount,
      remainingBalance: 0,
      itemSnapshots,
    }
  }

  const requested =
    typeof params.requestedOnlineAmount === 'number' &&
    Number.isFinite(params.requestedOnlineAmount)
      ? Math.round(params.requestedOnlineAmount)
      : minOnlinePayable
  const selectedOnlinePayable = Math.min(totalAmount, Math.max(minOnlinePayable, requested))
  const baseRemainingBalance = Math.max(0, totalAmount - selectedOnlinePayable)

  if (baseRemainingBalance <= 0) {
    return {
      featureEnabled: true,
      eligible: false,
      totalAmount,
      partialPaymentFee: feeForPartialOption,
      minOnlinePayable,
      maxOnlinePayable: totalAmount,
      selectedOnlinePayable: totalAmount,
      remainingBalance: 0,
      itemSnapshots,
    }
  }

  return {
    featureEnabled: true,
    eligible: true,
    totalAmount: totalAmount + feeForPartialOption,
    partialPaymentFee: feeForPartialOption,
    minOnlinePayable,
    maxOnlinePayable: totalAmount,
    selectedOnlinePayable,
    remainingBalance: baseRemainingBalance + feeForPartialOption,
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
