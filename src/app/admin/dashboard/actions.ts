'use server'

import { revalidatePath, updateTag } from 'next/cache'
import { isAuthenticated } from '@/server/auth/admin-auth'
import { CATALOG_CACHE_TAGS } from '@/server/services/catalog-service'
import {
  cloneProductBySlug,
  pushOrderToShiprocketService,
  quickUpdateProductBySlug,
  removeCategoryBySlug,
  removeOrderByNumber,
  removeProductBySlug,
  removeReviewService,
  reorderCategoriesInOrder,
  seedCatalogAction,
  setOrderFulfillment,
  setOrderPaid,
  setOrderStatus,
  setReviewModerationStatus,
  syncOrderShiprocketTrackingService,
  upsertCategoryFromForm,
  upsertProductFromForm,
  upsertSettingsFromForm,
  upsertSiteContentFromForm,
  type ActionResult,
} from '@/server/services/admin-service'

async function ensureAdmin() {
  if (!(await isAuthenticated())) {
    throw new Error('Not authorized')
  }
}

function revalidateStore() {
  revalidatePath('/')
  revalidatePath('/shop')
  revalidatePath('/shop/[category]', 'page')
  revalidatePath('/gift-finder')
  revalidatePath('/build-hamper')
  revalidatePath('/admin/dashboard', 'layout')
}

export async function saveProduct(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
  const res = await upsertProductFromForm(formData)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidateStore()
    if (res.slug) revalidatePath(`/product/${res.slug}`)
  }
  return res
}

export async function quickUpdateProduct(
  slug: string,
  patch: { inStock?: boolean; bestSeller?: boolean; active?: boolean },
): Promise<ActionResult> {
  await ensureAdmin()
  const res = await quickUpdateProductBySlug(slug, patch)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidateStore()
    revalidatePath(`/product/${slug}`)
  }
  return res
}

export async function deleteProduct(slug: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await removeProductBySlug(slug)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidateStore()
    revalidatePath(`/product/${slug}`)
  }
  return res
}

export async function cloneProduct(slug: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await cloneProductBySlug(slug)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.products)
    revalidateStore()
  }
  return res
}

export async function saveCategory(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
  const res = await upsertCategoryFromForm(formData)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.categories)
    revalidateStore()
  }
  return res
}

export async function deleteCategory(slug: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await removeCategoryBySlug(slug)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.categories)
    revalidateStore()
  }
  return res
}

export async function reorderCategories(orderedSlugs: string[]): Promise<ActionResult> {
  await ensureAdmin()
  const res = await reorderCategoriesInOrder(orderedSlugs)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.categories)
    revalidateStore()
  }
  return res
}

export async function saveSiteContent(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
  const res = await upsertSiteContentFromForm(formData)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.siteContent)
    revalidatePath('/')
    revalidatePath('/about')
    revalidatePath('/contact')
    revalidatePath('/shop')
    revalidatePath('/policies/[slug]', 'page')
    revalidatePath('/admin/dashboard/content')
  }
  return res
}

export async function saveSettings(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
  const res = await upsertSettingsFromForm(formData)
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.siteContent)
    revalidatePath('/')
    revalidatePath('/checkout')
    revalidatePath('/contact')
    revalidatePath('/about')
    revalidatePath('/shop')
    revalidatePath('/admin/dashboard/settings')
  }
  return res
}

export async function updateOrderStatus(orderNumber: string, status: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await setOrderStatus(orderNumber, status)
  if (res.ok) {
    if (res.stockRestored) {
      updateTag(CATALOG_CACHE_TAGS.products)
      revalidateStore()
    }
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard')
    revalidatePath('/account')
  }
  return res
}

export async function markOrderPaid(orderNumber: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await setOrderPaid(orderNumber)
  if (res.ok) {
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard')
    revalidatePath('/account')
  }
  return res
}

export async function deleteOrder(orderNumber: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await removeOrderByNumber(orderNumber)
  if (res.ok) {
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard')
    revalidatePath('/account')
  }
  return res
}

export async function updateOrderFulfillment(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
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
    revalidatePath('/account')
  }
  return res
}

export async function runSeed(): Promise<ActionResult> {
  await ensureAdmin()
  const res = await seedCatalogAction()
  if (res.ok) {
    updateTag(CATALOG_CACHE_TAGS.products)
    updateTag(CATALOG_CACHE_TAGS.categories)
    revalidateStore()
  }
  return res
}

export async function pushOrderToShiprocket(orderNumber: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await pushOrderToShiprocketService(orderNumber)
  if (res.ok) {
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/admin/dashboard')
    revalidatePath('/account')
  }
  return res
}

export async function syncOrderShiprocketTracking(orderNumber: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await syncOrderShiprocketTrackingService(orderNumber)
  if (res.ok) {
    revalidatePath('/admin/dashboard/orders')
    revalidatePath('/account')
  }
  return res
}

export async function moderateReview(
  reviewId: string,
  status: string,
  productSlug?: string,
): Promise<ActionResult> {
  await ensureAdmin()
  const res = await setReviewModerationStatus(reviewId, status)
  if (res.ok) {
    revalidatePath('/admin/dashboard/reviews')
    revalidatePath('/admin/dashboard')
    if (productSlug) revalidatePath(`/product/${productSlug}`)
  }
  return res
}

export async function deleteReview(reviewId: string, productSlug?: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await removeReviewService(reviewId)
  if (res.ok) {
    revalidatePath('/admin/dashboard/reviews')
    revalidatePath('/admin/dashboard')
    if (productSlug) revalidatePath(`/product/${productSlug}`)
  }
  return res
}
