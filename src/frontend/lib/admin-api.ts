import { apiFetch } from '@/frontend/lib/api-client'
import { clearLiveCatalogCache } from '@/frontend/lib/live-catalog-client'
import type { ReviewStatus } from '@/shared/types/commerce'

export type ActionResult = { ok: boolean; message: string; slug?: string }

async function callAdminJson<T extends ActionResult = ActionResult>(
  path: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: unknown,
): Promise<T> {
  try {
    const res = await apiFetch(path, {
      method,
      ...(body !== undefined
        ? {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : {}),
    })
    const data = (await res.json().catch(() => null)) as
      | (T & { error?: string; message?: string })
      | null
    if (!data) {
      return {
        ok: res.ok,
        message: res.ok ? 'Completed.' : `Request failed (${res.status})`,
      } as T
    }
    if (!res.ok && data.ok !== false) {
      return {
        ...data,
        ok: false,
        message: data.message || data.error || `Request failed (${res.status})`,
      } as T
    }
    if (data.ok && typeof window !== 'undefined') {
      clearLiveCatalogCache()
      window.dispatchEvent(new Event('bb-admin-refresh'))
    }
    return {
      ...data,
      ok: Boolean(data.ok),
      message: data.message || data.error || (res.ok ? 'Saved.' : `Request failed (${res.status})`),
    } as T
  } catch {
    return { ok: false, message: 'Network error. Please check backend connection.' } as T
  }
}

async function callAdminFormData<T extends ActionResult = ActionResult>(
  path: string,
  method: 'POST' | 'PUT',
  formData: FormData,
): Promise<T> {
  try {
    const res = await apiFetch(path, {
      method,
      body: formData,
    })
    const data = (await res.json().catch(() => null)) as
      | (T & { error?: string; message?: string })
      | null
    if (!data) {
      return {
        ok: res.ok,
        message: res.ok ? 'Saved.' : `Request failed (${res.status})`,
      } as T
    }
    if (!res.ok && data.ok !== false) {
      return {
        ...data,
        ok: false,
        message: data.message || data.error || `Request failed (${res.status})`,
      } as T
    }
    if (data.ok && typeof window !== 'undefined') {
      clearLiveCatalogCache()
      window.dispatchEvent(new Event('bb-admin-refresh'))
    }
    return {
      ...data,
      ok: Boolean(data.ok),
      message: data.message || data.error || (res.ok ? 'Saved.' : `Request failed (${res.status})`),
    } as T
  } catch {
    return { ok: false, message: 'Network error. Please check backend connection.' } as T
  }
}

export async function adminLogin(username: string, password: string): Promise<{
  ok: boolean
  error?: string
}> {
  try {
    const res = await apiFetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
    const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Invalid credentials. Please try again.' }
    }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Unable to reach admin backend right now.' }
  }
}

export async function adminLogout(): Promise<void> {
  await apiFetch('/api/admin/logout', { method: 'POST' }).catch(() => null)
}

export async function saveProduct(formData: FormData): Promise<ActionResult> {
  return callAdminFormData('/api/admin/products', 'POST', formData)
}

export async function deleteProduct(slug: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/products/${encodeURIComponent(slug)}`, 'DELETE')
}

export async function quickUpdateProduct(
  slug: string,
  patch: { inStock?: boolean; bestSeller?: boolean; active?: boolean },
): Promise<ActionResult> {
  return callAdminJson(`/api/admin/products/${encodeURIComponent(slug)}`, 'PATCH', patch)
}

export async function cloneProduct(slug: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/products/${encodeURIComponent(slug)}/clone`, 'POST')
}

export async function quickUpdateInventoryAction(input: {
  slug: string
  price: number
  originalPrice?: number | ''
  stockQuantity: number
  lowStockThreshold: number
  trackInventory: boolean
  inStock: boolean
  costPrice?: number | ''
}): Promise<ActionResult> {
  return callAdminJson('/api/admin/inventory', 'POST', input)
}

export async function saveCategory(formData: FormData): Promise<ActionResult> {
  return callAdminFormData('/api/admin/categories', 'POST', formData)
}

export async function deleteCategory(slug: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/categories/${encodeURIComponent(slug)}`, 'DELETE')
}

export async function reorderCategories(orderedSlugs: string[]): Promise<ActionResult> {
  return callAdminJson('/api/admin/categories/reorder', 'POST', { orderedSlugs })
}

export async function saveSiteContent(formData: FormData): Promise<ActionResult> {
  return callAdminFormData('/api/admin/content', 'PUT', formData)
}

export async function runSeed(): Promise<ActionResult> {
  return callAdminJson('/api/admin/seed', 'POST')
}

export async function updateOrderStatus(orderNumber: string, status: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/orders/${encodeURIComponent(orderNumber)}/status`, 'PATCH', {
    status,
  })
}

export async function markOrderPaid(orderNumber: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/orders/${encodeURIComponent(orderNumber)}/paid`, 'POST')
}

export async function deleteOrder(orderNumber: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/orders/${encodeURIComponent(orderNumber)}`, 'DELETE')
}

export async function updateOrderFulfillment(formData: FormData): Promise<ActionResult> {
  const orderNumber = String(formData.get('orderNumber') || '').trim()
  if (!orderNumber) return { ok: false, message: 'Missing order number.' }
  return callAdminFormData(
    `/api/admin/orders/${encodeURIComponent(orderNumber)}/fulfillment`,
    'POST',
    formData,
  )
}

export async function pushOrderToShiprocket(orderNumber: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/orders/${encodeURIComponent(orderNumber)}/shiprocket`, 'POST')
}

export async function syncOrderShiprocketTracking(orderNumber: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/orders/${encodeURIComponent(orderNumber)}/tracking-sync`, 'POST')
}

export async function approveDispatchAction(orderNumber: string): Promise<ActionResult> {
  return callAdminJson(
    `/api/admin/orders/${encodeURIComponent(orderNumber)}/dispatch-approve`,
    'POST',
  )
}

export async function dispatchShiprocketAction(
  orderNumber: string,
  courierCompanyId?: number,
): Promise<ActionResult> {
  return callAdminJson(`/api/admin/shipments/${encodeURIComponent(orderNumber)}/dispatch`, 'POST', {
    ...(courierCompanyId ? { courierCompanyId } : {}),
  })
}

export async function syncTrackingAction(orderNumber: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/shipments/${encodeURIComponent(orderNumber)}/sync`, 'POST')
}

export async function cancelShipmentAction(orderNumber: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/shipments/${encodeURIComponent(orderNumber)}/cancel`, 'POST')
}

export async function issueRefundAction(
  orderNumber: string,
  amountInr?: number,
  reason?: string,
): Promise<ActionResult> {
  return callAdminJson(`/api/admin/payments/${encodeURIComponent(orderNumber)}/refund`, 'POST', {
    ...(amountInr !== undefined ? { amountInr } : {}),
    ...(reason !== undefined ? { reason } : {}),
  })
}

export async function reconcilePaymentsAction(): Promise<ActionResult> {
  return callAdminJson('/api/admin/payments/reconcile', 'POST')
}

export async function saveHamperConfigAction(input: unknown): Promise<ActionResult> {
  return callAdminJson('/api/admin/hampers', 'POST', input)
}

export async function deleteHamperConfigAction(slug: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/hampers/${encodeURIComponent(slug)}`, 'DELETE')
}

export async function saveCouponAction(input: unknown): Promise<ActionResult> {
  return callAdminJson('/api/admin/coupons', 'POST', input)
}

export async function toggleCouponAction(code: string, active: boolean): Promise<ActionResult> {
  return callAdminJson(`/api/admin/coupons/${encodeURIComponent(code)}`, 'PATCH', { active })
}

export async function deleteCouponAction(code: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/coupons/${encodeURIComponent(code)}`, 'DELETE')
}

export async function moderateReviewAction(
  reviewId: string,
  status: ReviewStatus,
  adminNote = '',
): Promise<ActionResult> {
  return callAdminJson(`/api/admin/reviews/${encodeURIComponent(reviewId)}`, 'PATCH', {
    status,
    adminNote,
  })
}

export async function deleteReviewAction(reviewId: string): Promise<ActionResult> {
  return callAdminJson(`/api/admin/reviews/${encodeURIComponent(reviewId)}`, 'DELETE')
}

export async function toggleCustomerBlockAction(
  uid: string,
  blocked: boolean,
): Promise<ActionResult> {
  return callAdminJson(`/api/admin/customers/${encodeURIComponent(uid)}/block`, 'PATCH', {
    blocked,
  })
}

export async function saveSiteSettingsAction(input: unknown): Promise<ActionResult> {
  return callAdminJson('/api/admin/settings', 'PUT', input)
}

export async function saveAdminUserAction(input: unknown): Promise<ActionResult> {
  return callAdminJson('/api/admin/users', 'POST', input)
}

export async function toggleAdminUserAction(
  username: string,
  active: boolean,
): Promise<ActionResult> {
  return callAdminJson(`/api/admin/users/${encodeURIComponent(username)}`, 'PATCH', { active })
}

export async function recordOfflineBalanceAction(input: {
  orderNumber: string
  amount: number
  method: 'cash-at-handover' | 'upi-direct' | 'bank-transfer'
  referenceNumber?: string
  note?: string
}): Promise<ActionResult> {
  return callAdminJson(
    `/api/admin/orders/${encodeURIComponent(input.orderNumber)}/balance`,
    'POST',
    {
      amount: input.amount,
      method: input.method,
      referenceNumber: input.referenceNumber,
      note: input.note,
    },
  )
}

export async function triggerStorefrontRebuild(): Promise<ActionResult> {
  return callAdminJson('/api/admin/catalog/rebuild', 'POST')
}
