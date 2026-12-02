'use server'

import { revalidatePath } from 'next/cache'
import { isAuthenticated } from '@/server/auth/admin-auth'
import {
  removeCategoryBySlug,
  removeProductBySlug,
  seedCatalogAction,
  setOrderStatus,
  upsertCategoryFromForm,
  upsertProductFromForm,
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
  revalidatePath('/admin/dashboard', 'layout')
}

export async function saveProduct(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
  const res = await upsertProductFromForm(formData)
  if (res.ok) {
    revalidateStore()
    if (res.slug) revalidatePath(`/product/${res.slug}`)
  }
  return res
}

export async function deleteProduct(slug: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await removeProductBySlug(slug)
  if (res.ok) {
    revalidateStore()
    revalidatePath(`/product/${slug}`)
  }
  return res
}

export async function saveCategory(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
  const res = await upsertCategoryFromForm(formData)
  if (res.ok) revalidateStore()
  return res
}

export async function deleteCategory(slug: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await removeCategoryBySlug(slug)
  if (res.ok) revalidateStore()
  return res
}

export async function saveSiteContent(formData: FormData): Promise<ActionResult> {
  await ensureAdmin()
  const res = await upsertSiteContentFromForm(formData)
  if (res.ok) {
    revalidatePath('/')
    revalidatePath('/about')
    revalidatePath('/shop')
  }
  return res
}

export async function updateOrderStatus(orderNumber: string, status: string): Promise<ActionResult> {
  await ensureAdmin()
  const res = await setOrderStatus(orderNumber, status)
  if (res.ok) revalidatePath('/admin/dashboard/orders')
  return res
}

export async function runSeed(): Promise<ActionResult> {
  await ensureAdmin()
  const res = await seedCatalogAction()
  if (res.ok) revalidateStore()
  return res
}
