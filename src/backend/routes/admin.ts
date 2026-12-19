import {
  ADMIN_COOKIE_NAME,
  ADMIN_SESSION_MAX_AGE,
  type AdminSession,
  authenticateAdminCredentials,
  createSession,
  destroySession,
  getAdminSession,
  isRoleAllowed,
} from '@/backend/auth/admin-auth'
import { getAuthSecurityAlertsSummary } from '@/backend/auth/auth-audit'
import {
  getAdminCustomersList,
  getAdminDashboardAnalytics,
  getAdminEngagementFeed,
  getAdminPaymentsList,
  getAdminReviewsList,
  getAllCouponsAdmin,
  getAllHamperConfigsAdmin,
  listAdminUsersAdmin,
  quickUpdateProductInventoryAndPricing,
  saveSiteSettingsAdmin,
  setCustomerBlockedAdmin,
  toggleAdminUserActiveAdmin,
  toggleCouponActiveAdmin,
  upsertAdminUserAdmin,
  upsertCouponAdmin,
  upsertHamperConfigAdmin,
  deleteCouponAdmin,
  deleteHamperConfigAdmin,
  deleteReviewAdmin,
} from '@/backend/admin/admin-operations-service'
import {
  type ActionResult,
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
} from '@/backend/admin/admin-service'
import { getRecentAuditLogs, logAdminAction } from '@/backend/admin/audit-service'
import {
  invalidateCacheTags,
  scheduleCloudflarePagesRebuild,
  triggerCloudflareDeployHook,
} from '@/backend/cache/ttl-cache'
import {
  CATALOG_CACHE_TAGS,
  getAllProductsForAdmin,
  getCategories,
  getSiteContent,
} from '@/backend/catalog/catalog-service'
import { SETTINGS_CACHE_TAG, getLiveSiteSettings } from '@/backend/catalog/pricing-service'
import { isDbEnabled, isShiprocketEnabled } from '@/backend/config/env'
import { moderateReview } from '@/backend/customers/engagement-service'
import { AppError, apiError, apiSuccess, jsonResponse } from '@/backend/http/api-response'
import { serializeCookie } from '@/backend/http/request-context'
import { getOrders, getOrdersPaginated } from '@/backend/orders/order-service'
import {
  issueOrderRefund,
  reconcileExpiredOrders,
  recordOfflineBalanceCollection,
} from '@/backend/payment/payment-service'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import {
  approveOrderForDispatch,
  cancelOrderShipment,
  createAndDispatchShiprocketShipment,
  getAllShipments,
  syncShipmentTracking,
} from '@/backend/shipping/shipment-service'
import { refundRequestSchema } from '@/backend/validation/schemas'
import type { AdminRole, ReviewStatus } from '@/shared/types/commerce'

const isProd = () => process.env.NODE_ENV === 'production'
const PRIVATE_HEADERS = { 'Cache-Control': 'no-store, private, max-age=0' }

function errMsg(error: unknown, fallback: string): string {
  if (error instanceof AppError) return error.message
  console.error('[api/admin] unexpected error:', error)
  return fallback
}

function actionJson(res: ActionResult, statusIfFail = 400): Response {
  return jsonResponse(res, {
    status: res.ok ? 200 : statusIfFail,
    headers: PRIVATE_HEADERS,
  })
}

async function readFormDataFromReq(req: Request, maxBytes = 16 * 1024 * 1024): Promise<FormData> {
  const declared = Number(req.headers.get('content-length') || 0)
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new AppError('Request payload too large.', 413, 'PAYLOAD_TOO_LARGE')
  }
  const ct = (req.headers.get('content-type') || '').toLowerCase()
  if (ct.includes('multipart/form-data') || ct.includes('application/x-www-form-urlencoded')) {
    return req.formData()
  }
  const body = await readBoundedJson<Record<string, unknown>>(req, maxBytes)
  if (!body.ok) {
    throw new AppError(body.error, body.status, 'INVALID_BODY')
  }
  const fd = new FormData()
  for (const [k, v] of Object.entries(body.data)) {
    if (v === undefined || v === null) continue
    if (Array.isArray(v)) {
      for (const item of v) fd.append(k, typeof item === 'string' ? item : JSON.stringify(item))
    } else if (typeof v === 'object') {
      fd.set(k, JSON.stringify(v))
    } else {
      fd.set(k, String(v))
    }
  }
  return fd
}

async function requireAdmin(
  req: Request,
  allowedRoles?: readonly AdminRole[],
): Promise<{ session: AdminSession; err: null } | { session: null; err: Response }> {
  const session = await getAdminSession(req)
  if (!session) {
    return {
      session: null,
      err: jsonResponse(
        { ok: false, message: 'Unauthorized. Please log in again.', error: 'Unauthorized', code: 'ADMIN_UNAUTHORIZED' },
        { status: 401, headers: PRIVATE_HEADERS },
      ),
    }
  }
  if (allowedRoles && !isRoleAllowed(session.adminRole, allowedRoles)) {
    return {
      session: null,
      err: jsonResponse(
        {
          ok: false,
          message: `Forbidden: requires ${allowedRoles.join(' or ')} role (signed in as ${session.adminRole}).`,
          error: 'Forbidden',
          code: 'ADMIN_FORBIDDEN',
        },
        { status: 403, headers: PRIVATE_HEADERS },
      ),
    }
  }
  return { session, err: null }
}

function invalidateCatalogAndScheduleRebuild(tags: string[], reason: string) {
  invalidateCacheTags(tags)
  scheduleCloudflarePagesRebuild(reason)
}

/* ----------------------------- Admin Auth Routes ----------------------------- */

export async function handleAdminLoginPost(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  const ip = getClientIp(req.headers)
  const [rl, progressiveLock] = await Promise.all([
    distributedRateLimit(`admin_login_${ip}`, 5, 5 * 60 * 1000, { failClosedInProd: true }),
    distributedRateLimit(`admin_login_lock_${ip}`, 12, 30 * 60 * 1000, { failClosedInProd: true }),
  ])
  if (!rl.allowed || !progressiveLock.allowed) {
    const wait = !progressiveLock.allowed ? progressiveLock.remainingSeconds : rl.remainingSeconds
    return jsonResponse(
      { ok: false, error: `Too many login attempts. Please try again in ${wait} seconds.` },
      { status: 429, headers: PRIVATE_HEADERS },
    )
  }

  const body = await readBoundedJson<{ username?: string; password?: string }>(req, 8 * 1024)
  if (!body.ok) return apiError(body.error, body.status, 'INVALID_BODY')

  const username = String(body.data.username ?? '').trim()
  const password = String(body.data.password ?? '')

  const authResult = await authenticateAdminCredentials(username, password)
  if (!authResult.ok) {
    if (isDbEnabled()) {
      await logAdminAction({
        action: 'auth.login_failed',
        entityType: 'admin_auth',
        entityId: username || ip,
        summary: 'Failed admin login attempt',
        ip,
      }).catch(() => null)
    }
    return jsonResponse(
      { ok: false, error: 'Invalid credentials. Please try again.' },
      { status: 401, headers: PRIVATE_HEADERS },
    )
  }

  const token = await createSession({
    adminRole: authResult.adminRole,
    adminId: authResult.adminId,
    ...(typeof authResult.tokenVersion === 'number' ? { tokenVersion: authResult.tokenVersion } : {}),
  })

  if (isDbEnabled()) {
    await logAdminAction({
      action: 'auth.login_success',
      entityType: 'admin_auth',
      entityId: authResult.adminId,
      actorRole: authResult.adminRole,
      actorId: authResult.adminId,
      summary: `${authResult.displayName} (${authResult.adminRole}) signed in`,
      ip,
    }).catch(() => null)
  }

  const headers = new Headers(PRIVATE_HEADERS)
  headers.set(
    'Set-Cookie',
    serializeCookie(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isProd(),
      sameSite: 'strict',
      path: '/',
      maxAge: ADMIN_SESSION_MAX_AGE,
    }),
  )

  return jsonResponse(
    {
      ok: true,
      session: {
        adminRole: authResult.adminRole,
        adminId: authResult.adminId,
      },
    },
    { status: 200, headers },
  )
}

export async function handleAdminLogoutPost(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const ip = getClientIp(req.headers)
  const session = await getAdminSession(req).catch(() => null)
  await destroySession()
  if (isDbEnabled()) {
    await logAdminAction({
      action: 'auth.logout',
      entityType: 'admin_auth',
      entityId: session?.adminId || ip,
      actorRole: session?.adminRole,
      actorId: session?.adminId,
      summary: `Admin signed out${session ? ` (${session.adminRole})` : ''}`,
      ip,
    }).catch(() => null)
  }
  const headers = new Headers(PRIVATE_HEADERS)
  headers.set(
    'Set-Cookie',
    serializeCookie(ADMIN_COOKIE_NAME, '', {
      httpOnly: true,
      secure: isProd(),
      sameSite: 'strict',
      path: '/',
      maxAge: 0,
    }),
  )
  return jsonResponse({ ok: true }, { status: 200, headers })
}

export async function handleAdminSessionGet(req: Request): Promise<Response> {
  const session = await getAdminSession(req)
  if (!session) {
    return jsonResponse(
      { ok: false, authenticated: false, session: null },
      { status: 401, headers: PRIVATE_HEADERS },
    )
  }
  return jsonResponse(
    { ok: true, authenticated: true, session },
    { status: 200, headers: PRIVATE_HEADERS },
  )
}

/* ----------------------------- Admin Dashboard Data Loaders ----------------------------- */

export async function handleAdminDashboardGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const includeMargin = guard.session.adminRole !== 'staff'
  const [stats, authAlerts] = await Promise.all([
    getAdminDashboardAnalytics(includeMargin),
    getAuthSecurityAlertsSummary(),
  ])
  return apiSuccess(
    { session: guard.session, dbEnabled: isDbEnabled(), stats, authAlerts },
    200,
    PRIVATE_HEADERS,
  )
}

export async function handleAdminProductsGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const canManageCost = guard.session.adminRole !== 'staff'
  const [products, categories] = await Promise.all([
    getAllProductsForAdmin(canManageCost),
    getCategories(),
  ])
  return apiSuccess({ products, categories, canManageCost }, 200, PRIVATE_HEADERS)
}

export async function handleAdminCategoriesGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const canManageCost = guard.session.adminRole !== 'staff'
  const [categories, products] = await Promise.all([
    getCategories(),
    getAllProductsForAdmin(canManageCost),
  ])
  const countsBySlug: Record<string, number> = {}
  for (const c of categories) {
    countsBySlug[c.slug] = products.filter(
      (p) => p.active !== false && p.categories.includes(c.slug),
    ).length
  }
  return apiSuccess({ categories, countsBySlug }, 200, PRIVATE_HEADERS)
}

export async function handleAdminContentGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const content = await getSiteContent()
  return apiSuccess({ content }, 200, PRIVATE_HEADERS)
}

export async function handleAdminOrdersGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const orders = await getOrders()
  return apiSuccess(
    {
      orders,
      dbOn: isDbEnabled(),
      shiprocketOn: isShiprocketEnabled(),
      canCollectBalance: guard.session.adminRole !== 'staff',
    },
    200,
    PRIVATE_HEADERS,
  )
}

export async function handleAdminShipmentsGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const [{ orders }, shipments] = await Promise.all([
    getOrdersPaginated({ page: 1, limit: 100 }),
    getAllShipments(100),
  ])
  return apiSuccess({ orders, shipments }, 200, PRIVATE_HEADERS)
}

export async function handleAdminPaymentsGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const payments = await getAdminPaymentsList(100)
  return apiSuccess({ payments }, 200, PRIVATE_HEADERS)
}

export async function handleAdminHampersGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const canManageCost = guard.session.adminRole !== 'staff'
  const [configs, products] = await Promise.all([
    getAllHamperConfigsAdmin(),
    getAllProductsForAdmin(canManageCost),
  ])
  return apiSuccess({ configs, products }, 200, PRIVATE_HEADERS)
}

export async function handleAdminCouponsGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const coupons = await getAllCouponsAdmin()
  return apiSuccess({ coupons }, 200, PRIVATE_HEADERS)
}

export async function handleAdminCustomersGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const [customers, engagement] = await Promise.all([
    getAdminCustomersList(100),
    getAdminEngagementFeed(),
  ])
  return apiSuccess({ customers, engagement }, 200, PRIVATE_HEADERS)
}

export async function handleAdminReviewsGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const status = new URL(req.url).searchParams.get('status') || undefined
  const reviews = await getAdminReviewsList(status)
  return apiSuccess({ reviews }, 200, PRIVATE_HEADERS)
}

export async function handleAdminSettingsGet(req: Request): Promise<Response> {
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const isOwner = guard.session.adminRole === 'owner'
  const isPrivileged = guard.session.adminRole === 'owner' || guard.session.adminRole === 'admin'
  const [settings, logs, adminUsers] = await Promise.all([
    getLiveSiteSettings(),
    getRecentAuditLogs(20),
    isOwner ? listAdminUsersAdmin() : Promise.resolve([]),
  ])
  return apiSuccess(
    { session: guard.session, isOwner, isPrivileged, settings, logs, adminUsers },
    200,
    PRIVATE_HEADERS,
  )
}

/* ----------------------------- Admin Mutation Handlers ----------------------------- */

export async function handleAdminSaveProduct(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin', 'staff'])
  if (guard.err) return guard.err
  try {
    const formData = await readFormDataFromReq(req)
    const ip = getClientIp(req.headers)
    const res = await upsertProductFromForm(formData, {
      adminRole: guard.session.adminRole,
      adminId: guard.session.adminId,
      ip,
    })
    if (res.ok) invalidateCatalogAndScheduleRebuild([CATALOG_CACHE_TAGS.products], 'product-save')
    return actionJson(res)
  } catch (err) {
    return actionJson({ ok: false, message: errMsg(err, 'Failed to save product.') })
  }
}

export async function handleAdminQuickUpdateProduct(
  req: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const body = await readBoundedJson<{ inStock?: boolean; bestSeller?: boolean; active?: boolean }>(req, 8 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  const { slug } = await context.params
  const res = await quickUpdateProductBySlug(decodeURIComponent(slug), body.data)
  if (res.ok) invalidateCatalogAndScheduleRebuild([CATALOG_CACHE_TAGS.products], 'product-quick-update')
  return actionJson(res)
}

export async function handleAdminCloneProduct(
  req: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const { slug } = await context.params
  const res = await cloneProductBySlug(decodeURIComponent(slug))
  if (res.ok) invalidateCatalogAndScheduleRebuild([CATALOG_CACHE_TAGS.products], 'product-clone')
  return actionJson(res)
}

export async function handleAdminDeleteProduct(
  req: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const { slug } = await context.params
  const res = await removeProductBySlug(decodeURIComponent(slug))
  if (res.ok) invalidateCatalogAndScheduleRebuild([CATALOG_CACHE_TAGS.products], 'product-delete')
  return actionJson(res)
}

export async function handleAdminQuickUpdateInventory(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const body = await readBoundedJson<{
    slug: string
    price: number
    originalPrice?: number | ''
    stockQuantity: number
    lowStockThreshold: number
    trackInventory: boolean
    inStock: boolean
    costPrice?: number | ''
  }>(req, 16 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  try {
    await quickUpdateProductInventoryAndPricing(body.data, getClientIp(req.headers), {
      adminRole: guard.session.adminRole,
      adminId: guard.session.adminId,
    })
    invalidateCatalogAndScheduleRebuild([CATALOG_CACHE_TAGS.products], 'inventory-update')
    return actionJson({ ok: true, message: 'Inventory & pricing updated.' })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to update inventory.') })
  }
}

export async function handleAdminSaveCategory(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  try {
    const fd = await readFormDataFromReq(req)
    const res = await upsertCategoryFromForm(fd)
    if (res.ok) invalidateCatalogAndScheduleRebuild([CATALOG_CACHE_TAGS.categories], 'category-save')
    return actionJson(res)
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to save category.') })
  }
}

export async function handleAdminDeleteCategory(
  req: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const { slug } = await context.params
  const res = await removeCategoryBySlug(decodeURIComponent(slug))
  if (res.ok) {
    invalidateCatalogAndScheduleRebuild([CATALOG_CACHE_TAGS.categories, CATALOG_CACHE_TAGS.products], 'category-delete')
  }
  return actionJson(res)
}

export async function handleAdminReorderCategories(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const body = await readBoundedJson<{ orderedSlugs?: unknown }>(req, 16 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  const slugs = body.data.orderedSlugs
  if (!Array.isArray(slugs) || slugs.some((s) => typeof s !== 'string' || !s.trim())) {
    return actionJson({ ok: false, message: 'orderedSlugs must be an array of category slugs.' }, 400)
  }
  const res = await reorderCategoriesInOrder(slugs)
  if (res.ok) invalidateCatalogAndScheduleRebuild([CATALOG_CACHE_TAGS.categories], 'category-reorder')
  return actionJson(res)
}

export async function handleAdminSaveContent(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  try {
    const fd = await readFormDataFromReq(req)
    const res = await upsertSiteContentFromForm(fd)
    if (res.ok) invalidateCatalogAndScheduleRebuild([CATALOG_CACHE_TAGS.siteContent], 'site-content')
    return actionJson(res)
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to save site content.') })
  }
}

export async function handleAdminSeed(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const res = await seedCatalogAction()
  if (res.ok) {
    invalidateCatalogAndScheduleRebuild(
      [CATALOG_CACHE_TAGS.products, CATALOG_CACHE_TAGS.categories, SETTINGS_CACHE_TAG],
      'catalog-seed',
    )
  }
  return actionJson(res)
}

export async function handleAdminUpdateOrderStatus(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const body = await readBoundedJson<{ status: string }>(req, 8 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  const { orderNumber } = await context.params
  const res = await setOrderStatus(decodeURIComponent(orderNumber), body.data.status)
  return actionJson(res)
}

export async function handleAdminMarkOrderPaid(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const { orderNumber } = await context.params
  const res = await setOrderPaid(decodeURIComponent(orderNumber))
  return actionJson(res)
}

export async function handleAdminDeleteOrder(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const { orderNumber } = await context.params
  const res = await removeOrderByNumber(decodeURIComponent(orderNumber))
  return actionJson(res)
}

export async function handleAdminUpdateOrderFulfillment(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const { orderNumber } = await context.params
  try {
    const fd = await readFormDataFromReq(req)
    const cleanOrder = decodeURIComponent(orderNumber || String(fd.get('orderNumber') || '')).trim()
    if (!cleanOrder) return actionJson({ ok: false, message: 'Missing order number.' })
    const res = await setOrderFulfillment(
      cleanOrder,
      {
        paymentStatus: fd.get('paymentStatus') || undefined,
        courierName: fd.get('courierName') || '',
        awbCode: fd.get('awbCode') || '',
        trackingUrl: fd.get('trackingUrl') || '',
        substitutionNote: fd.get('substitutionNote') || '',
      },
      { adminRole: guard.session.adminRole },
    )
    return actionJson(res)
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to update fulfillment details.') })
  }
}

export async function handleAdminOrderPushShiprocket(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const { orderNumber } = await context.params
  const res = await pushOrderToShiprocketService(decodeURIComponent(orderNumber))
  return actionJson(res)
}

export async function handleAdminOrderSyncTracking(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const { orderNumber } = await context.params
  const res = await syncOrderShiprocketTrackingService(decodeURIComponent(orderNumber))
  return actionJson(res)
}

export async function handleAdminApproveDispatch(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const { orderNumber } = await context.params
  const cleanOrder = decodeURIComponent(orderNumber)
  try {
    await approveOrderForDispatch(cleanOrder, getClientIp(req.headers))
    return actionJson({ ok: true, message: `Order #${cleanOrder} approved for dispatch.` })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to approve dispatch.') })
  }
}

export async function handleAdminRecordOfflineBalance(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const body = await readBoundedJson<{
    amount: number
    method: 'cash-at-handover' | 'upi-direct' | 'bank-transfer'
    referenceNumber?: string
    note?: string
  }>(req, 8 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  const { orderNumber } = await context.params
  try {
    const updated = await recordOfflineBalanceCollection({
      orderNumber: decodeURIComponent(orderNumber),
      amount: body.data.amount,
      method: body.data.method,
      referenceNumber: body.data.referenceNumber,
      note: body.data.note,
      actorRole: guard.session.adminRole,
      actorId: guard.session.adminId,
      ip: getClientIp(req.headers),
    })
    return actionJson({
      ok: true,
      message: `Recorded ₹${body.data.amount} for #${updated.orderNumber}. Outstanding: ₹${updated.outstandingBalance ?? 0}.`,
    })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to record balance receipt.') })
  }
}

export async function handleAdminShipmentDispatch(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const body = await readBoundedJson<{ courierCompanyId?: number }>(req, 4 * 1024)
  const courierCompanyId = body.ok ? body.data.courierCompanyId : undefined
  const { orderNumber } = await context.params
  try {
    const shipment = await createAndDispatchShiprocketShipment({
      orderNumber: decodeURIComponent(orderNumber),
      courierCompanyId,
      ip: getClientIp(req.headers),
    })
    return actionJson({ ok: true, message: `Shiprocket dispatched! AWB: ${shipment.awbCode || 'created'}` })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Shiprocket dispatch failed.') })
  }
}

export async function handleAdminShipmentSync(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const { orderNumber } = await context.params
  try {
    const shipment = await syncShipmentTracking(decodeURIComponent(orderNumber))
    return actionJson({ ok: true, message: `Tracking synced: ${shipment.status}` })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to sync tracking.') })
  }
}

export async function handleAdminShipmentCancel(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const { orderNumber } = await context.params
  const cleanOrder = decodeURIComponent(orderNumber)
  try {
    await cancelOrderShipment(cleanOrder, getClientIp(req.headers))
    return actionJson({ ok: true, message: `Shipment for #${cleanOrder} cancelled.` })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to cancel shipment.') })
  }
}

export async function handleAdminIssueRefund(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const body = await readBoundedJson<{ amountInr?: number; reason?: string }>(req, 8 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  const parsed = refundRequestSchema.safeParse(body.data)
  if (!parsed.success) {
    return actionJson({ ok: false, message: parsed.error.issues[0]?.message || 'Invalid refund details.' })
  }
  const { orderNumber } = await context.params
  try {
    const res = await issueOrderRefund({
      orderNumber: decodeURIComponent(orderNumber),
      amountInr: parsed.data.amountInr,
      reason: parsed.data.reason,
      ip: getClientIp(req.headers),
    })
    return actionJson({ ok: true, message: `Refund ₹${res.refundedInr} processed (${res.refundId}).` })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to process refund.') })
  }
}

export async function handleAdminReconcilePayments(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  try {
    const res = await reconcileExpiredOrders()
    return actionJson({
      ok: true,
      message: `Reconciled ${res.scanned} pending orders (${res.reconciledPaid} paid, ${res.expiredCancelled} expired).`,
    })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Payment reconciliation failed.') })
  }
}

export async function handleAdminSaveHamperConfig(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const body = await readBoundedJson(req, 32 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  try {
    await upsertHamperConfigAdmin(body.data, getClientIp(req.headers))
    scheduleCloudflarePagesRebuild('hamper-config-save')
    return actionJson({ ok: true, message: 'Hamper configuration saved.' })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to save hamper config.') })
  }
}

export async function handleAdminDeleteHamperConfig(
  req: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const { slug } = await context.params
  try {
    await deleteHamperConfigAdmin(decodeURIComponent(slug), getClientIp(req.headers))
    scheduleCloudflarePagesRebuild('hamper-config-delete')
    return actionJson({ ok: true, message: 'Hamper configuration deleted.' })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to delete hamper config.') })
  }
}

export async function handleAdminSaveCoupon(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const body = await readBoundedJson(req, 16 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  try {
    await upsertCouponAdmin(body.data, getClientIp(req.headers))
    return actionJson({ ok: true, message: 'Coupon saved.' })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to save coupon.') })
  }
}

export async function handleAdminToggleCoupon(
  req: Request,
  context: { params: Promise<{ code: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const body = await readBoundedJson<{ active: boolean }>(req, 4 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  const { code } = await context.params
  const cleanCode = decodeURIComponent(code)
  try {
    await toggleCouponActiveAdmin(cleanCode, Boolean(body.data.active), getClientIp(req.headers))
    return actionJson({ ok: true, message: `Coupon ${cleanCode} ${body.data.active ? 'enabled' : 'disabled'}.` })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to toggle coupon.') })
  }
}

export async function handleAdminDeleteCoupon(
  req: Request,
  context: { params: Promise<{ code: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const { code } = await context.params
  const cleanCode = decodeURIComponent(code)
  try {
    await deleteCouponAdmin(cleanCode, getClientIp(req.headers))
    return actionJson({ ok: true, message: `Coupon ${cleanCode} deleted.` })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to delete coupon.') })
  }
}

export async function handleAdminModerateReview(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const body = await readBoundedJson<{ status: ReviewStatus; adminNote?: string }>(req, 8 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  const { id } = await context.params
  try {
    await moderateReview({
      reviewId: decodeURIComponent(id),
      status: body.data.status,
      adminNote: body.data.adminNote || '',
      ip: getClientIp(req.headers),
    })
    invalidateCacheTags([CATALOG_CACHE_TAGS.products])
    return actionJson({ ok: true, message: `Review marked as ${body.data.status}.` })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to moderate review.') })
  }
}

export async function handleAdminDeleteReview(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req)
  if (guard.err) return guard.err
  const { id } = await context.params
  try {
    await deleteReviewAdmin(decodeURIComponent(id), getClientIp(req.headers))
    invalidateCacheTags([CATALOG_CACHE_TAGS.products])
    return actionJson({ ok: true, message: 'Review deleted.' })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to delete review.') })
  }
}

export async function handleAdminToggleCustomerBlock(
  req: Request,
  context: { params: Promise<{ uid: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const body = await readBoundedJson<{ blocked: boolean }>(req, 4 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  const { uid } = await context.params
  try {
    await setCustomerBlockedAdmin(decodeURIComponent(uid), Boolean(body.data.blocked), getClientIp(req.headers))
    return actionJson({ ok: true, message: `Customer ${body.data.blocked ? 'blocked' : 'unblocked'}.` })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to update customer status.') })
  }
}

export async function handleAdminSaveSettings(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const body = await readBoundedJson(req, 32 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  try {
    await saveSiteSettingsAdmin(body.data, getClientIp(req.headers), {
      adminRole: guard.session.adminRole,
      adminId: guard.session.adminId,
    })
    invalidateCatalogAndScheduleRebuild(
      [SETTINGS_CACHE_TAG, CATALOG_CACHE_TAGS.siteContent],
      'site-settings',
    )
    return actionJson({ ok: true, message: 'Business settings saved to database.' })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to save settings.') })
  }
}

export async function handleAdminSaveUser(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner'])
  if (guard.err) return guard.err
  const body = await readBoundedJson(req, 16 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  try {
    await upsertAdminUserAdmin(body.data, {
      adminRole: guard.session.adminRole,
      adminId: guard.session.adminId,
      ip: getClientIp(req.headers),
    })
    return actionJson({ ok: true, message: 'Admin user saved.' })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to save admin user.') })
  }
}

export async function handleAdminToggleUser(
  req: Request,
  context: { params: Promise<{ username: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner'])
  if (guard.err) return guard.err
  const body = await readBoundedJson<{ active: boolean }>(req, 4 * 1024)
  if (!body.ok) return actionJson({ ok: false, message: body.error }, body.status)
  const { username } = await context.params
  const cleanUser = decodeURIComponent(username)
  try {
    await toggleAdminUserActiveAdmin(cleanUser, Boolean(body.data.active), {
      adminRole: guard.session.adminRole,
      adminId: guard.session.adminId,
      ip: getClientIp(req.headers),
    })
    return actionJson({ ok: true, message: `User ${cleanUser} ${body.data.active ? 'enabled' : 'disabled'}.` })
  } catch (error) {
    return actionJson({ ok: false, message: errMsg(error, 'Failed to update admin user status.') })
  }
}

export async function handleAdminTriggerRebuild(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const guard = await requireAdmin(req, ['owner', 'admin'])
  if (guard.err) return guard.err
  const result = await triggerCloudflareDeployHook(undefined, 'manual')
  return jsonResponse({ ok: result.triggered, message: result.message }, {
    status: result.triggered ? 200 : 400,
    headers: PRIVATE_HEADERS,
  })
}
