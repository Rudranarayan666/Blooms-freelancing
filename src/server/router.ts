import { applyCorsHeaders, handleCorsPreflight } from '@/backend/security/cors'
import { apiError } from '@/backend/http/api-response'
import { runWithRequestContext } from '@/backend/http/request-context'
import * as authRoutes from '@/backend/routes/auth'
import * as catalogRoutes from '@/backend/routes/catalog'
import * as customerRoutes from '@/backend/routes/customer'
import * as commerceRoutes from '@/backend/routes/commerce'
import * as webhookRoutes from '@/backend/routes/webhooks'
import * as adminRoutes from '@/backend/routes/admin'

type RouteHandler = (req: Request, params: Record<string, string>) => Promise<Response>

interface RouteEntry {
  method: string
  pattern: RegExp
  paramNames: string[]
  handler: RouteHandler
}

const routes: RouteEntry[] = []

function addRoute(method: string, path: string, handler: RouteHandler) {
  const paramNames: string[] = []
  const regexStr = path.replace(/:([A-Za-z0-9_]+)/g, (_, name) => {
    paramNames.push(name)
    return '([^/]+)'
  })
  routes.push({
    method: method.toUpperCase(),
    pattern: new RegExp(`^${regexStr}/?$`),
    paramNames,
    handler,
  })
}

/* --- Health & Readiness --- */
addRoute('GET', '/health', () => webhookRoutes.handleHealthCheck())
addRoute('GET', '/ready', () => webhookRoutes.handleHealthCheck())
addRoute('GET', '/api/health', () => webhookRoutes.handleHealthCheck())

/* --- Customer Authentication (MSG91 OTP + Google OIDC PKCE) --- */
addRoute('POST', '/api/auth/otp/send', (req) => authRoutes.handleOtpSend(req))
addRoute('POST', '/api/auth/otp/resend', (req) => authRoutes.handleOtpResend(req))
addRoute('POST', '/api/auth/otp/verify', (req) => authRoutes.handleOtpVerify(req))
addRoute('POST', '/api/auth/email/signup', (req) => authRoutes.handleEmailSignup(req))
addRoute('POST', '/api/auth/email/verify-signup', (req) => authRoutes.handleEmailVerifySignup(req))
addRoute('POST', '/api/auth/email/resend', (req) => authRoutes.handleEmailResend(req))
addRoute('POST', '/api/auth/email/login', (req) => authRoutes.handleEmailLogin(req))
addRoute('POST', '/api/auth/email/forgot-password', (req) => authRoutes.handleEmailForgotPassword(req))
addRoute('POST', '/api/auth/email/reset-password', (req) => authRoutes.handleEmailResetPassword(req))
addRoute('GET', '/api/auth/google/start', (req) => authRoutes.handleGoogleStart(req))
addRoute('GET', '/api/auth/google/callback', (req) => authRoutes.handleGoogleCallback(req))
addRoute('GET', '/api/auth/google/pending', (req) => authRoutes.handleGooglePendingGet(req))
addRoute('POST', '/api/auth/google/pending', (req) => authRoutes.handleGooglePendingCancel(req))
addRoute('POST', '/api/auth/logout', (req) => authRoutes.handleCustomerLogout(req))
addRoute('POST', '/api/auth/logout-all', (req) => authRoutes.handleCustomerLogoutAll(req))

/* --- Public Catalog, Hampers, Config & Reviews --- */
addRoute('GET', '/api/catalog', (req) => catalogRoutes.handleCatalogList(req))
addRoute('GET', '/api/catalog/export', (req) => catalogRoutes.handlePublicCatalogExport(req))
addRoute('GET', '/api/catalog/:slug', (req, p) =>
  catalogRoutes.handleCatalogBySlug(req, { params: Promise.resolve({ slug: p.slug }) }),
)
addRoute('GET', '/api/hampers', (req) => catalogRoutes.handleHampersList(req))
addRoute('POST', '/api/hampers/calculate', (req) => catalogRoutes.handleHamperCalculate(req))
addRoute('GET', '/api/store-config', (req) => catalogRoutes.handleStoreConfigGet(req))
addRoute('GET', '/api/store-status', (req) => catalogRoutes.handleStoreStatusGet(req))
addRoute('GET', '/api/reviews', (req) => catalogRoutes.handleReviewsGet(req))
addRoute('POST', '/api/reviews', (req) => commerceRoutes.handleReviewsPost(req))

/* --- Customer Account, Profile, Addresses, Cart & Wishlist --- */
addRoute('GET', '/api/account/overview', (req) => customerRoutes.handleAccountOverviewGet(req))
addRoute('POST', '/api/account/profile', (req) => customerRoutes.handleLegacyAccountProfilePost(req))
addRoute('POST', '/api/account/delete', (req) => customerRoutes.handleAccountDelete(req))
addRoute('DELETE', '/api/account/delete', (req) => customerRoutes.handleAccountDelete(req))
addRoute('GET', '/api/customer/profile', (req) => customerRoutes.handleCustomerProfileGet(req))
addRoute('PATCH', '/api/customer/profile', (req) => customerRoutes.handleCustomerProfilePatch(req))
addRoute('POST', '/api/customer/complete-profile', (req) => customerRoutes.handleCompleteProfile(req))
addRoute('GET', '/api/customer/addresses', (req) => customerRoutes.handleAddressesGet(req))
addRoute('POST', '/api/customer/addresses', (req) => customerRoutes.handleAddressesPost(req))
addRoute('PATCH', '/api/customer/addresses/:id', (req, p) =>
  customerRoutes.handleAddressPatch(req, { params: Promise.resolve({ id: p.id }) }),
)
addRoute('DELETE', '/api/customer/addresses/:id', (req, p) =>
  customerRoutes.handleAddressDelete(req, { params: Promise.resolve({ id: p.id }) }),
)
addRoute('GET', '/api/customer/personalisation', (req) => customerRoutes.handlePersonalisationGet(req))
addRoute('POST', '/api/customer/personalisation', (req) => customerRoutes.handlePersonalisationPost(req))

addRoute('GET', '/api/cart', (req) => commerceRoutes.handleCartGet(req))
addRoute('PUT', '/api/cart', (req) => commerceRoutes.handleCartPut(req))
addRoute('DELETE', '/api/cart', (req) => commerceRoutes.handleCartDelete(req))
addRoute('POST', '/api/cart/quote', (req) => commerceRoutes.handleCartQuote(req))
addRoute('GET', '/api/wishlist', (req) => commerceRoutes.handleWishlistGet(req))
addRoute('PUT', '/api/wishlist', (req) => commerceRoutes.handleWishlistPut(req))
addRoute('POST', '/api/wishlist/toggle', (req) => commerceRoutes.handleWishlistToggle(req))

/* --- Checkout, Orders, Payments, Shipping & Uploads --- */
addRoute('POST', '/api/checkout', (req) => commerceRoutes.handleCheckoutPost(req))
addRoute('GET', '/api/orders', (req) => commerceRoutes.handleOrdersList(req))
addRoute('GET', '/api/orders/:orderNumber', (req, p) =>
  commerceRoutes.handleOrderByNumberGet(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/orders/:orderNumber/reorder', (req, p) =>
  commerceRoutes.handleOrderReorder(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/orders/:orderNumber/substitution', (req, p) =>
  commerceRoutes.handleOrderSubstitution(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('GET', '/api/orders/:orderNumber/track', (req, p) =>
  commerceRoutes.handleOrderTrackingGet(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('GET', '/api/orders/:orderNumber/tracking', (req, p) =>
  commerceRoutes.handleOrderTrackingGet(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)

addRoute('POST', '/api/payments/razorpay/order', (req) => commerceRoutes.handleRazorpayOrderCreate(req))
addRoute('POST', '/api/payments/razorpay/verify', (req) => commerceRoutes.handleRazorpayVerify(req))
addRoute('GET', '/api/shipping/serviceability', (req) => commerceRoutes.handleShippingServiceability(req))
addRoute('POST', '/api/contact', (req) => commerceRoutes.handleContactPost(req))
addRoute('POST', '/api/newsletter', (req) => commerceRoutes.handleNewsletterPost(req))
addRoute('DELETE', '/api/newsletter', (req) => commerceRoutes.handleNewsletterDelete(req))
addRoute('POST', '/api/upload', (req) => commerceRoutes.handleUploadPost(req))

/* --- Webhooks & Internal Reconciliation --- */
addRoute('POST', '/api/webhooks/razorpay', (req) => webhookRoutes.handleRazorpayWebhook(req))
addRoute('POST', '/api/webhooks/shiprocket', (req) => webhookRoutes.handleShiprocketWebhook(req))
addRoute('GET', '/api/internal/reconcile-payments', (req) => webhookRoutes.handleReconcilePayments(req))
addRoute('POST', '/api/internal/reconcile-payments', (req) => webhookRoutes.handleReconcilePayments(req))

/* --- Admin Auth & Operations API --- */
addRoute('POST', '/api/admin/login', (req) => adminRoutes.handleAdminLoginPost(req))
addRoute('POST', '/api/admin/logout', (req) => adminRoutes.handleAdminLogoutPost(req))
addRoute('GET', '/api/admin/session', (req) => adminRoutes.handleAdminSessionGet(req))
addRoute('GET', '/api/admin/dashboard', (req) => adminRoutes.handleAdminDashboardGet(req))

addRoute('GET', '/api/admin/products', (req) => adminRoutes.handleAdminProductsGet(req))
addRoute('POST', '/api/admin/products', (req) => adminRoutes.handleAdminSaveProduct(req))
addRoute('PATCH', '/api/admin/products/:slug', (req, p) =>
  adminRoutes.handleAdminQuickUpdateProduct(req, { params: Promise.resolve({ slug: p.slug }) }),
)
addRoute('POST', '/api/admin/products/:slug/clone', (req, p) =>
  adminRoutes.handleAdminCloneProduct(req, { params: Promise.resolve({ slug: p.slug }) }),
)
addRoute('DELETE', '/api/admin/products/:slug', (req, p) =>
  adminRoutes.handleAdminDeleteProduct(req, { params: Promise.resolve({ slug: p.slug }) }),
)
addRoute('POST', '/api/admin/inventory', (req) => adminRoutes.handleAdminQuickUpdateInventory(req))

addRoute('GET', '/api/admin/categories', (req) => adminRoutes.handleAdminCategoriesGet(req))
addRoute('POST', '/api/admin/categories', (req) => adminRoutes.handleAdminSaveCategory(req))
addRoute('POST', '/api/admin/categories/reorder', (req) => adminRoutes.handleAdminReorderCategories(req))
addRoute('DELETE', '/api/admin/categories/:slug', (req, p) =>
  adminRoutes.handleAdminDeleteCategory(req, { params: Promise.resolve({ slug: p.slug }) }),
)

addRoute('GET', '/api/admin/content', (req) => adminRoutes.handleAdminContentGet(req))
addRoute('PUT', '/api/admin/content', (req) => adminRoutes.handleAdminSaveContent(req))
addRoute('POST', '/api/admin/seed', (req) => adminRoutes.handleAdminSeed(req))

addRoute('GET', '/api/admin/orders', (req) => adminRoutes.handleAdminOrdersGet(req))
addRoute('PATCH', '/api/admin/orders/:orderNumber/status', (req, p) =>
  adminRoutes.handleAdminUpdateOrderStatus(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/admin/orders/:orderNumber/paid', (req, p) =>
  adminRoutes.handleAdminMarkOrderPaid(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('DELETE', '/api/admin/orders/:orderNumber', (req, p) =>
  adminRoutes.handleAdminDeleteOrder(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/admin/orders/:orderNumber/fulfillment', (req, p) =>
  adminRoutes.handleAdminUpdateOrderFulfillment(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/admin/orders/:orderNumber/shiprocket', (req, p) =>
  adminRoutes.handleAdminOrderPushShiprocket(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/admin/orders/:orderNumber/tracking-sync', (req, p) =>
  adminRoutes.handleAdminOrderSyncTracking(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/admin/orders/:orderNumber/dispatch-approve', (req, p) =>
  adminRoutes.handleAdminApproveDispatch(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/admin/orders/:orderNumber/balance', (req, p) =>
  adminRoutes.handleAdminRecordOfflineBalance(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)

addRoute('GET', '/api/admin/shipments', (req) => adminRoutes.handleAdminShipmentsGet(req))
addRoute('POST', '/api/admin/shipments/:orderNumber/dispatch', (req, p) =>
  adminRoutes.handleAdminShipmentDispatch(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/admin/shipments/:orderNumber/sync', (req, p) =>
  adminRoutes.handleAdminShipmentSync(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/admin/shipments/:orderNumber/cancel', (req, p) =>
  adminRoutes.handleAdminShipmentCancel(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)

addRoute('GET', '/api/admin/payments', (req) => adminRoutes.handleAdminPaymentsGet(req))
addRoute('POST', '/api/admin/payments/:orderNumber/refund', (req, p) =>
  adminRoutes.handleAdminIssueRefund(req, { params: Promise.resolve({ orderNumber: p.orderNumber }) }),
)
addRoute('POST', '/api/admin/payments/reconcile', (req) => adminRoutes.handleAdminReconcilePayments(req))

addRoute('GET', '/api/admin/hampers', (req) => adminRoutes.handleAdminHampersGet(req))
addRoute('POST', '/api/admin/hampers', (req) => adminRoutes.handleAdminSaveHamperConfig(req))
addRoute('DELETE', '/api/admin/hampers/:slug', (req, p) =>
  adminRoutes.handleAdminDeleteHamperConfig(req, { params: Promise.resolve({ slug: p.slug }) }),
)

addRoute('GET', '/api/admin/coupons', (req) => adminRoutes.handleAdminCouponsGet(req))
addRoute('POST', '/api/admin/coupons', (req) => adminRoutes.handleAdminSaveCoupon(req))
addRoute('PATCH', '/api/admin/coupons/:code', (req, p) =>
  adminRoutes.handleAdminToggleCoupon(req, { params: Promise.resolve({ code: p.code }) }),
)
addRoute('DELETE', '/api/admin/coupons/:code', (req, p) =>
  adminRoutes.handleAdminDeleteCoupon(req, { params: Promise.resolve({ code: p.code }) }),
)

addRoute('GET', '/api/admin/customers', (req) => adminRoutes.handleAdminCustomersGet(req))
addRoute('PATCH', '/api/admin/customers/:uid/block', (req, p) =>
  adminRoutes.handleAdminToggleCustomerBlock(req, { params: Promise.resolve({ uid: p.uid }) }),
)

addRoute('GET', '/api/admin/reviews', (req) => adminRoutes.handleAdminReviewsGet(req))
addRoute('PATCH', '/api/admin/reviews/:id', (req, p) =>
  adminRoutes.handleAdminModerateReview(req, { params: Promise.resolve({ id: p.id }) }),
)
addRoute('DELETE', '/api/admin/reviews/:id', (req, p) =>
  adminRoutes.handleAdminDeleteReview(req, { params: Promise.resolve({ id: p.id }) }),
)

addRoute('GET', '/api/admin/settings', (req) => adminRoutes.handleAdminSettingsGet(req))
addRoute('PUT', '/api/admin/settings', (req) => adminRoutes.handleAdminSaveSettings(req))
addRoute('POST', '/api/admin/users', (req) => adminRoutes.handleAdminSaveUser(req))
addRoute('PATCH', '/api/admin/users/:username', (req, p) =>
  adminRoutes.handleAdminToggleUser(req, { params: Promise.resolve({ username: p.username }) }),
)
addRoute('POST', '/api/admin/catalog/rebuild', (req) => adminRoutes.handleAdminTriggerRebuild(req))

function applyPrivateResponseHeaders(pathname: string, res: Response): Response {
  const headers = new Headers(res.headers)
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Frame-Options', 'DENY')
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  headers.set('X-Permitted-Cross-Domain-Policies', 'none')
  if (process.env.NODE_ENV === 'production') {
    headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')
  }
  if (
    pathname.startsWith('/api/admin') ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/customer') ||
    pathname.startsWith('/api/account') ||
    pathname.startsWith('/api/orders') ||
    pathname.startsWith('/api/checkout') ||
    pathname.startsWith('/api/payments') ||
    pathname.startsWith('/api/cart') ||
    pathname.startsWith('/api/wishlist')
  ) {
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
    if (!headers.has('Cache-Control')) {
      headers.set('Cache-Control', 'no-store, private, max-age=0')
    }
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  })
}

export async function dispatchBackendRequest(req: Request): Promise<Response> {
  const pathname = new URL(req.url).pathname

  if (req.method.toUpperCase() === 'OPTIONS') {
    return handleCorsPreflight(req)
  }

  return runWithRequestContext(req, async () => {
    const method = req.method.toUpperCase()
    for (const route of routes) {
      if (route.method !== method) continue
      const match = route.pattern.exec(pathname)
      if (!match) continue
      const params: Record<string, string> = {}
      route.paramNames.forEach((name, idx) => {
        params[name] = match[idx + 1] ?? ''
      })
      const rawRes = await route.handler(req, params)
      return applyPrivateResponseHeaders(pathname, applyCorsHeaders(rawRes, req))
    }

    const notFound = apiError('API route not found', 404, 'NOT_FOUND')
    return applyPrivateResponseHeaders(pathname, applyCorsHeaders(notFound, req))
  })
}
