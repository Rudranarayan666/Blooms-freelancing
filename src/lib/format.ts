export const formatPrice = (price: number) => `₹${price.toLocaleString('en-IN')}`

export function getDiscountInfo(price: number, originalPrice?: number) {
  if (!originalPrice || !Number.isFinite(price) || price <= 0 || originalPrice <= price) {
    return { hasDiscount: false, percent: 0, savings: 0 }
  }
  const savings = Math.round(originalPrice - price)
  const percent = Math.round((savings / originalPrice) * 100)
  return {
    hasDiscount: percent >= 1 && savings > 0,
    percent,
    savings,
  }
}

export function computeShippingFee(
  subtotal: number,
  deliveryFee = 0,
  freeDeliveryAbove = 999,
): number {
  if (!deliveryFee || deliveryFee <= 0 || subtotal <= 0) return 0
  if (freeDeliveryAbove > 0 && subtotal >= freeDeliveryAbove) return 0
  return deliveryFee
}
