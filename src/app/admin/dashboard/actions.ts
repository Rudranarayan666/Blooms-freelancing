'use server'

import { revalidatePath, updateTag } from 'next/cache'
import { headers } from 'next/headers'
import { AppError } from '@/backend/http/api-response'
import { refundRequestSchema } from '@/backend/validation/schemas'
import { getAdminSession, isRoleAllowed, type AdminSession } from '@/backend/auth/admin-auth'
import type { AdminRole } from '@/shared/types/commerce'
import { getClientIp } from '@/backend/security/rate-limit'
import { CATALOG_CACHE_TAGS } from '@/backend/catalog/catalog-service'
import { SETTINGS_CACHE_TAG } from '@/backend/catalog/pricing-service'
import {
  cloneProductBySlug,
  pushOrderToShiprocketService,
  quickUpdateProductBySlug,
  removeCategoryBySlug,
  removeOrderByNumber,
  removeProductBySlug,
  reorderCategoriesInOrder,
  seedCatalogAction,
  setOrderFulfillment,
  setOrderPaid,
  setOrderStatus,
  syncOrderShiprocketTrackingService,
  upsertCategoryFromForm,
  upsertProductFromForm,
  upsertSiteContentFromForm,
  type ActionResult,
} from '@/backend/admin/admin-service'
import {
  deleteCouponAdmin,
  deleteHamperConfigAdmin,
  deleteReviewAdmin,
  quickUpdateProductInventoryAndPricing,
  saveSiteSettingsAdmin,
  setCustomerBlockedAdmin,
  toggleAdminUserActiveAdmin,
  toggleCouponActiveAdmin,
  upsertAdminUserAdmin,
  upsertCouponAdmin,
  upsertHamperConfigAdmin,
} from '@/backend/admin/admin-operations-service'
import {
  issueOrderRefund,
  reconcileExpiredOrders,
  recordOfflineBalanceCollection,
} from '@/backend/payment/payment-service'
import {
  approveOrderForDispatch,
  cancelOrderShipment,
  createAndDispatchShiprocketShipment,
  syncShipmentTracking,
} from '@/backend/shipping/shipment-service'
import { moderateReview } from '@/backend/customers/engagement-service'
import type { ReviewStatus } from '@/shared/types/commerce'

async function requireAuthorizedAdmin(): Promise<ActionResult | null> {
  if (!(await getAdminSession())) {
    return { ok: false, message: 'Unauthorized. Please log in again.' }
  }
  return null
}

async function requireAuthorizedAdminRole(
  allowedRoles: readonly AdminRole[],
): Promise<{ session: AdminSession; error: null } | { session: null; error: ActionResult }> {
  const session = await getAdminSession()
  if (!session) {
    return { session: null, error: { ok: false, message: 'Unauthorized. Please log in again.' } }
  }
  if (!isRoleAllowed(session.adminRole, allowedRoles)) {
    return {
      session: null,
      error: {
        ok: false,
        message: `Forbidden: requires ${allowedRoles.join(' or ')} role (signed in as ${session.adminRole}).`,
      },
    }
  }
  return { session, error: null }
}

async function getAdminIp(): Promise<string> {
  const h = await headers()
  return getClientIp(h)
}

function revalidateStore() {
  revalidatePath('/')
  revalidatePath('/shop')
  revalidatePath('/shop/[category]', 'page')
  revalidatePath('/build-hamper')
  revalidatePath('/gift-finder')
  revalidatePath('/admin/dashboard', 'layout')
}

function errMsg(error: unknown, fallback: string): string {
  if (error instanceof AppError) {
    return error.message
  }
  console.error('[admin/actions] unexpected error:', error)
  return fallback
}

export async function saveProduct(formData: FormData): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin', 'staff'])
  if (auth.error) return auth.error
  const res = await upsertProductFromForm(formData, {
    adminRole: auth.session.adminRole,
    adminId: auth.session.adminId,
    ip: await getAdminIp(),
  })
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidateStore()
    if (res.slug) revalidatePath(`/product/${res.slug}`)
  }
  return res
}

export async function deleteProduct(slug: string): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin'])
  if (auth.error) return auth.error
  const res = await removeProductBySlug(slug)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidateStore()
    revalidatePath(`/product/${slug}`)
  }
  return res
}

export async function saveCategory(formData: FormData): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  const res = await upsertCategoryFromForm(formData)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.categories)
    revalidateStore()
  }
  return res
}

export async function deleteCategory(slug: string): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin'])
  if (auth.error) return auth.error
  const res = await removeCategoryBySlug(slug)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.categories)
    revalidateStore()
  }
  return res
}

export async function saveSiteContent(formData: FormData): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  const res = await upsertSiteContentFromForm(formData)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.siteContent)
    revalidatePath('/')
    revalidatePath('/about')
    revalidatePath('/contact')
    revalidatePath('/shop')
    revalidatePath('/build-hamper')
    revalidatePath('/gift-finder')
    revalidatePath('/policies/[slug]', 'page')
  }
  return res
}

export async function updateOrderStatus(orderNumber: string, status: string): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  const res = await setOrderStatus(orderNumber, status)
  if (res.ok) {
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard/shipments')
    revalidatePath('/admin/dashboard')
    revalidatePath('/account')
  }
  return res
}

export async function runSeed(): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  const res = await seedCatalogAction()
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.products)
    updateTag(CATALOG_CACHE_TAGS.categories)
    updateTag(SETTINGS_CACHE_TAG)
    revalidateStore()
  }
  return res
}

export async function quickUpdateProduct(
  slug: string,
  patch: { inStock?: boolean; bestSeller?: boolean; active?: boolean },
): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  const res = await quickUpdateProductBySlug(slug, patch)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidateStore()
    revalidatePath(`/product/${slug}`)
  }
  return res
}

export async function cloneProduct(slug: string): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  const res = await cloneProductBySlug(slug)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidateStore()
  }
  return res
}

export async function reorderCategories(orderedSlugs: string[]): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  const res = await reorderCategoriesInOrder(orderedSlugs)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.categories)
    revalidateStore()
  }
  return res
}

export async function markOrderPaid(orderNumber: string): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin'])
  if (auth.error) return auth.error
  const res = await setOrderPaid(orderNumber)
  if (res.ok) {
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard')
    revalidatePath('/account')
  }
  return res
}

export async function deleteOrder(orderNumber: string): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin'])
  if (auth.error) return auth.error
  const res = await removeOrderByNumber(orderNumber)
  if (res.ok) {
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard')
    revalidatePath('/account')
  }
  return res
}

export async function updateOrderFulfillment(formData: FormData): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  const orderNumber = String(formData.get('orderNumber') || '').trim()
  if (!orderNumber) return { ok: false, message: 'Missing order number.' }
  const res = await setOrderFulfillment(orderNumber, {
    paymentStatus: formData.get('paymentStatus') || undefined,
    courierName: formData.get('courierName') || '',
    awbCode: formData.get('awbCode') || '',
    trackingUrl: formData.get('trackingUrl') || '',
    substitutionNote: formData.get('substitutionNote') || '',
  })
  if (res.ok) {
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard/shipments')
    revalidatePath('/admin/dashboard')
    revalidatePath('/account')
  }
  return res
}

export async function pushOrderToShiprocket(orderNumber: string): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  const res = await pushOrderToShiprocketService(orderNumber)
  if (res.ok) {
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard/shipments')
    revalidatePath('/admin/dashboard')
    revalidatePath('/account')
  }
  return res
}

export async function syncOrderShiprocketTracking(orderNumber: string): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  const res = await syncOrderShiprocketTrackingService(orderNumber)
  if (res.ok) {
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard/shipments')
    revalidatePath('/account')
  }
  return res
}

export async function quickUpdateInventoryAction(input: {
  slug: string
  price: number
  originalPrice?: number | ''
  stockQuantity: number
  lowStockThreshold: number
  trackInventory: boolean
  inStock: boolean
}): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    await quickUpdateProductInventoryAndPricing(input, await getAdminIp())
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidateStore()
    revalidatePath('/admin/dashboard/inventory')
    revalidatePath(`/product/${input.slug}`)
    return { ok: true, message: 'Inventory & pricing updated.' }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to update inventory.') }
  }
}

export async function approveDispatchAction(orderNumber: string): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    await approveOrderForDispatch(orderNumber, await getAdminIp())
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard/shipments')
    revalidatePath('/admin/dashboard')
    return { ok: true, message: `Order #${orderNumber} approved for dispatch.` }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to approve dispatch.') }
  }
}

export async function dispatchShiprocketAction(
  orderNumber: string,
  courierCompanyId?: number,
): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    const shipment = await createAndDispatchShiprocketShipment({
      orderNumber,
      courierCompanyId,
      ip: await getAdminIp(),
    })
    revalidatePath('/admin/dashboard/shipments')
    revalidatePath('/admin/dashboard/orders')
    return {
      ok: true,
      message: `Shiprocket dispatched! AWB: ${shipment.awbCode || 'created'}`,
    }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Shiprocket dispatch failed.') }
  }
}

export async function syncTrackingAction(orderNumber: string): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    const shipment = await syncShipmentTracking(orderNumber)
    revalidatePath('/admin/dashboard/shipments')
    revalidatePath('/admin/dashboard/orders')
    return { ok: true, message: `Tracking synced: ${shipment.status}` }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to sync tracking.') }
  }
}

export async function cancelShipmentAction(orderNumber: string): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    await cancelOrderShipment(orderNumber, await getAdminIp())
    revalidatePath('/admin/dashboard/shipments')
    revalidatePath('/admin/dashboard/orders')
    return { ok: true, message: `Shipment for #${orderNumber} cancelled.` }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to cancel shipment.') }
  }
}

export async function issueRefundAction(
  orderNumber: string,
  amountInr?: number,
  reason?: string,
): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin'])
  if (auth.error) return auth.error
  const parsed = refundRequestSchema.safeParse({
    ...(amountInr !== undefined ? { amountInr } : {}),
    ...(reason !== undefined ? { reason } : {}),
  })
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message || 'Invalid refund details.' }
  }
  try {
    const res = await issueOrderRefund({
      orderNumber,
      amountInr: parsed.data.amountInr,
      reason: parsed.data.reason,
      ip: await getAdminIp(),
    })
    revalidatePath('/admin/dashboard/payments')
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard')
    return { ok: true, message: `Refund ₹${res.refundedInr} processed (${res.refundId}).` }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to process refund.') }
  }
}

export async function reconcilePaymentsAction(): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    const res = await reconcileExpiredOrders()
    revalidatePath('/admin/dashboard/payments')
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard')
    return {
      ok: true,
      message: `Reconciled ${res.scanned} pending orders (${res.reconciledPaid} paid, ${res.expiredCancelled} expired).`,
    }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Payment reconciliation failed.') }
  }
}

export async function saveHamperConfigAction(input: unknown): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    await upsertHamperConfigAdmin(input, await getAdminIp())
    revalidatePath('/admin/dashboard/hampers')
    revalidatePath('/build-hamper')
    return { ok: true, message: 'Hamper configuration saved.' }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to save hamper config.') }
  }
}

export async function deleteHamperConfigAction(slug: string): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    await deleteHamperConfigAdmin(slug, await getAdminIp())
    revalidatePath('/admin/dashboard/hampers')
    revalidatePath('/build-hamper')
    return { ok: true, message: 'Hamper configuration deleted.' }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to delete hamper config.') }
  }
}

export async function saveCouponAction(input: unknown): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin'])
  if (auth.error) return auth.error
  try {
    await upsertCouponAdmin(input, await getAdminIp())
    revalidatePath('/admin/dashboard/coupons')
    return { ok: true, message: 'Coupon saved.' }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to save coupon.') }
  }
}

export async function toggleCouponAction(code: string, active: boolean): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin'])
  if (auth.error) return auth.error
  try {
    await toggleCouponActiveAdmin(code, active, await getAdminIp())
    revalidatePath('/admin/dashboard/coupons')
    return { ok: true, message: `Coupon ${code} ${active ? 'enabled' : 'disabled'}.` }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to toggle coupon.') }
  }
}

export async function deleteCouponAction(code: string): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin'])
  if (auth.error) return auth.error
  try {
    await deleteCouponAdmin(code, await getAdminIp())
    revalidatePath('/admin/dashboard/coupons')
    return { ok: true, message: `Coupon ${code} deleted.` }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to delete coupon.') }
  }
}

export async function moderateReviewAction(
  reviewId: string,
  status: ReviewStatus,
  adminNote = '',
): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    await moderateReview({ reviewId, status, adminNote, ip: await getAdminIp() })
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidatePath('/admin/dashboard/reviews')
    revalidatePath('/admin/dashboard')
    revalidatePath('/product/[slug]', 'page')
    return { ok: true, message: `Review marked as ${status}.` }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to moderate review.') }
  }
}

export async function deleteReviewAction(reviewId: string): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    await deleteReviewAdmin(reviewId, await getAdminIp())
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidatePath('/admin/dashboard/reviews')
    revalidatePath('/admin/dashboard')
    revalidatePath('/product/[slug]', 'page')
    return { ok: true, message: 'Review deleted.' }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to delete review.') }
  }
}

export async function toggleCustomerBlockAction(
  uid: string,
  blocked: boolean,
): Promise<ActionResult> {
  const unauth = await requireAuthorizedAdmin()
  if (unauth) return unauth
  try {
    await setCustomerBlockedAdmin(uid, blocked, await getAdminIp())
    revalidatePath('/admin/dashboard/customers')
    return { ok: true, message: `Customer ${blocked ? 'blocked' : 'unblocked'}.` }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to update customer status.') }
  }
}

export async function saveSiteSettingsAction(input: unknown): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin'])
  if (auth.error) return auth.error
  try {
    await saveSiteSettingsAdmin(input, await getAdminIp(), {
      adminRole: auth.session.adminRole,
      adminId: auth.session.adminId,
    })
    updateTag(SETTINGS_CACHE_TAG)
    revalidateStore()
    revalidatePath('/admin/dashboard/settings')
    revalidatePath('/contact')
    revalidatePath('/checkout')
    return { ok: true, message: 'Business settings saved to database.' }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to save settings.') }
  }
}

export async function saveAdminUserAction(input: unknown): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner'])
  if (auth.error) return auth.error
  try {
    await upsertAdminUserAdmin(input, {
      adminRole: auth.session.adminRole,
      adminId: auth.session.adminId,
      ip: await getAdminIp(),
    })
    revalidatePath('/admin/dashboard/settings')
    return { ok: true, message: 'Admin user saved.' }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to save admin user.') }
  }
}

export async function toggleAdminUserAction(
  username: string,
  active: boolean,
): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner'])
  if (auth.error) return auth.error
  try {
    await toggleAdminUserActiveAdmin(username, active, {
      adminRole: auth.session.adminRole,
      adminId: auth.session.adminId,
      ip: await getAdminIp(),
    })
    revalidatePath('/admin/dashboard/settings')
    return { ok: true, message: `User ${username} ${active ? 'enabled' : 'disabled'}.` }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to update admin user status.') }
  }
}

export async function recordOfflineBalanceAction(input: {
  orderNumber: string
  amount: number
  method: 'cash-at-handover' | 'upi-direct' | 'bank-transfer'
  referenceNumber?: string
  note?: string
}): Promise<ActionResult> {
  const auth = await requireAuthorizedAdminRole(['owner', 'admin'])
  if (auth.error) return auth.error
  try {
    const updated = await recordOfflineBalanceCollection({
      orderNumber: input.orderNumber,
      amount: input.amount,
      method: input.method,
      referenceNumber: input.referenceNumber,
      note: input.note,
      actorRole: auth.session.adminRole,
      actorId: auth.session.adminId,
      ip: await getAdminIp(),
    })
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard/payments')
    revalidatePath('/admin/dashboard')
    revalidatePath('/account')
    return {
      ok: true,
      message: `Recorded ₹${input.amount} for #${updated.orderNumber}. Outstanding: ₹${updated.outstandingBalance ?? 0}.`,
    }
  } catch (error) {
    return { ok: false, message: errMsg(error, 'Failed to record balance receipt.') }
  }
}
