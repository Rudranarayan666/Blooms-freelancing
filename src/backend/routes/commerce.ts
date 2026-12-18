import { z } from 'zod'
import { isAuthenticated } from '@/backend/auth/admin-auth'
import { getCustomerSession } from '@/backend/auth/customer-auth'
import { isDbEnabled, isProduction } from '@/backend/config/env'
import { getCustomerProfile, buildReorderCartPayload, updateCustomerSubstitutionResponse } from '@/backend/customers/customer-service'
import { submitContactInquiry, submitProductReview, subscribeNewsletter, unsubscribeNewsletter } from '@/backend/customers/engagement-service'
import { AppError, apiError, apiSuccess, jsonResponse } from '@/backend/http/api-response'
import { MAX_IMAGE_BYTES, uploadValidatedBuffer, validateDataUrlImage } from '@/backend/media/cloudinary'
import {
  clearCustomerCart,
  getCustomerCart,
  getCustomerWishlist,
  priceCartItems,
  saveCustomerCart,
  setCustomerWishlist,
  toggleCustomerWishlistItem,
} from '@/backend/orders/cart-wishlist-service'
import { getOrderByNumberForCustomer, getOrdersByCustomer } from '@/backend/orders/order-service'
import {
  createPrepaidOrderAndMaybeRazorpay,
  createRazorpayOrderForExistingOrder,
  verifyAndCaptureRazorpayPayment,
} from '@/backend/payment/payment-service'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { verifyTurnstileToken } from '@/backend/security/turnstile'
import { checkDeliveryServiceability, getCustomerOrderTracking } from '@/backend/shipping/shipment-service'
import {
  cartSyncSchema,
  checkoutPayloadSchema,
  contactInquirySchema,
  newsletterSubscribeSchema,
  pricingQuoteSchema,
  razorpayCreateOrderSchema,
  razorpayVerifySchema,
  reviewCreateSchema,
  substitutionApprovalSchema,
  wishlistSyncSchema,
  wishlistToggleSchema,
} from '@/backend/validation/schemas'

function parseOrderNumber(raw: string): string | null {
  let clean = ''
  try {
    clean = decodeURIComponent(raw || '').trim()
  } catch {
    return null
  }
  return /^[A-Za-z0-9_-]{3,40}$/.test(clean) ? clean : null
}

/* ----------------------------- Cart & Wishlist ----------------------------- */

export async function handleCartGet(req: Request): Promise<Response> {
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`cart_get_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many cart requests. Please slow down.', 429, 'RATE_LIMITED')
  try {
    const cart = await getCustomerCart(session.uid)
    return apiSuccess({ cart }, 200, { 'Cache-Control': 'no-store, private, max-age=0' })
  } catch (error) {
    console.error('[api/cart] GET error:', error)
    return apiError('Failed to load cart', 500, 'CART_ERROR')
  }
}

export async function handleCartPut(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`cart_sync_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many cart updates. Please slow down.', 429, 'RATE_LIMITED')

  const bodyResult = await readBoundedJson(req, 64 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

  const parsed = cartSyncSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid cart payload', 400, 'VALIDATION_ERROR')
  }

  try {
    const cart = await saveCustomerCart(session.uid, parsed.data)
    return apiSuccess({ cart })
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/cart] PUT error:', error)
    return apiError('Failed to save cart', 500, 'CART_ERROR')
  }
}

export async function handleCartDelete(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`cart_clear_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many cart updates. Please slow down.', 429, 'RATE_LIMITED')
  try {
    await clearCustomerCart(session.uid)
    return apiSuccess({ cleared: true })
  } catch (error) {
    console.error('[api/cart] DELETE error:', error)
    return apiError('Failed to clear cart', 500, 'CART_ERROR')
  }
}

export async function handleCartQuote(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`cart_quote_${ip}`, 40, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many quote requests.', 429, 'RATE_LIMITED')

  const bodyResult = await readBoundedJson(req, 64 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

  const parsed = pricingQuoteSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid pricing quote payload', 400, 'VALIDATION_ERROR')
  }

  try {
    const session = await getCustomerSession(req).catch(() => null)
    const quote = await priceCartItems({
      items: parsed.data.items,
      pincode: parsed.data.pincode,
      couponCode: parsed.data.couponCode,
      uid: session?.uid,
      requestedOnlineAmount: parsed.data.requestedOnlineAmount,
      paymentChoice: parsed.data.paymentChoice,
    })
    return apiSuccess({ quote, ...quote })
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/cart/quote] POST error:', error)
    return apiError('Failed to calculate cart quote', 500, 'QUOTE_ERROR')
  }
}

export async function handleWishlistGet(req: Request): Promise<Response> {
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`wishlist_get_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many wishlist requests.', 429, 'RATE_LIMITED')
  try {
    const wishlist = await getCustomerWishlist(session.uid)
    return apiSuccess({ wishlist }, 200, { 'Cache-Control': 'no-store, private, max-age=0' })
  } catch (error) {
    console.error('[api/wishlist] GET error:', error)
    return apiError('Failed to load wishlist', 500, 'WISHLIST_ERROR')
  }
}

export async function handleWishlistPut(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`wishlist_put_${session.uid}_${ip}`, 40, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many wishlist updates.', 429, 'RATE_LIMITED')

  const bodyResult = await readBoundedJson(req, 32 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

  const parsed = wishlistSyncSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid wishlist payload', 400, 'VALIDATION_ERROR')
  }

  try {
    const wishlist = await setCustomerWishlist(session.uid, parsed.data.slugs)
    return apiSuccess({ wishlist })
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/wishlist] PUT error:', error)
    return apiError('Failed to sync wishlist', 500, 'WISHLIST_ERROR')
  }
}

export async function handleWishlistToggle(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`wishlist_toggle_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many wishlist updates.', 429, 'RATE_LIMITED')

  const bodyResult = await readBoundedJson(req, 8 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

  const parsed = wishlistToggleSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid wishlist toggle payload', 400, 'VALIDATION_ERROR')
  }

  try {
    const wishlist = await toggleCustomerWishlistItem(session.uid, parsed.data.slug)
    return apiSuccess({ wishlist })
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/wishlist/toggle] POST error:', error)
    return apiError('Failed to update wishlist', 500, 'WISHLIST_ERROR')
  }
}

/* ----------------------------- Checkout & Orders ----------------------------- */

export async function handleCheckoutPost(req: Request): Promise<Response> {
  try {
    if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
      return jsonResponse({ error: 'Forbidden' }, { status: 403 })
    }

    if (isProduction() && !isDbEnabled()) {
      return jsonResponse({ error: 'Order service unavailable' }, { status: 503 })
    }

    const session = await getCustomerSession(req)
    if (!session) {
      return jsonResponse({ error: 'Unauthorized' }, { status: 401 })
    }
    if (session.phoneVerified === false) {
      return jsonResponse(
        { error: 'Please verify your mobile number before placing an order.', code: 'PHONE_NOT_VERIFIED' },
        { status: 403 },
      )
    }
    if (session.isProfileComplete === false) {
      return jsonResponse(
        { error: 'Please complete your profile details before placing an order.', code: 'PROFILE_INCOMPLETE' },
        { status: 403 },
      )
    }

    const ip = getClientIp(req.headers)
    const rl = await distributedRateLimit(`checkout_${session.uid}_${ip}`, 10, 5 * 60 * 1000)
    if (!rl.allowed) {
      return jsonResponse(
        { error: 'Too many checkout attempts. Please wait a moment.' },
        { status: 429 },
      )
    }

    const bodyResult = await readBoundedJson(req, 64 * 1024)
    if (!bodyResult.ok) {
      return jsonResponse({ error: bodyResult.error }, { status: bodyResult.status })
    }

    const parsed = checkoutPayloadSchema.safeParse(bodyResult.data)
    if (!parsed.success) {
      return jsonResponse(
        { error: parsed.error.issues[0]?.message || 'Invalid checkout payload' },
        { status: 400 },
      )
    }

    const result = await createPrepaidOrderAndMaybeRazorpay({
      uid: session.uid,
      phone: session.phone,
      items: parsed.data.items,
      customer: parsed.data.customer,
      couponCode: parsed.data.couponCode,
      idempotencyKey: parsed.data.idempotencyKey,
      personalisation: parsed.data.personalisation,
      substitutionPreference: parsed.data.substitutionPreference,
      requestedOnlineAmount: parsed.data.requestedOnlineAmount,
      paymentChoice: parsed.data.paymentChoice,
      requestedPaymentMethod: parsed.data.paymentMethod,
    })

    return jsonResponse({
      ok: true,
      orderNumber: result.orderNumber,
      subtotal: result.order.subtotal,
      discountAmount: result.order.discountAmount ?? 0,
      shippingFee: result.order.shippingFee ?? 0,
      totalAmount: result.order.totalAmount ?? result.order.subtotal,
      paymentMethod: result.order.paymentMethod,
      paymentLedgerStatus: result.order.paymentLedgerStatus ?? 'UNPAID',
      isPartialPaymentOrder: Boolean(result.order.isPartialPaymentOrder),
      onlineAdvanceExpected: result.order.onlineAdvanceExpected,
      outstandingBalance: result.order.outstandingBalance ?? 0,
      razorpay: result.razorpay,
    })
  } catch (err) {
    if (err instanceof AppError) {
      return jsonResponse({ error: err.message, code: err.code }, { status: err.status })
    }
    console.error('[checkout] unexpected error:', err)
    return jsonResponse({ error: 'Failed to place order' }, { status: 500 })
  }
}

export async function handleOrdersList(req: Request): Promise<Response> {
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`orders_list_${session.uid}_${ip}`, 40, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many order requests.', 429, 'RATE_LIMITED')
  try {
    const orders = await getOrdersByCustomer(session.uid, session.phone)
    return apiSuccess({ orders }, 200, { 'Cache-Control': 'no-store, private, max-age=0' })
  } catch (error) {
    console.error('[api/orders] GET error:', error)
    return apiError('Failed to fetch orders', 500, 'ORDERS_ERROR')
  }
}

export async function handleOrderByNumberGet(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`order_detail_${session.uid}_${ip}`, 40, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many order requests.', 429, 'RATE_LIMITED')
  try {
    const { orderNumber } = await context.params
    const cleanOrderNumber = parseOrderNumber(orderNumber)
    if (!cleanOrderNumber) return apiError('Invalid order number', 400, 'INVALID_ORDER_NUMBER')

    const order = await getOrderByNumberForCustomer(cleanOrderNumber, session.uid, session.phone)
    if (!order) return apiError('Order not found', 404, 'ORDER_NOT_FOUND')
    return apiSuccess({ order }, 200, { 'Cache-Control': 'no-store, private, max-age=0' })
  } catch (error) {
    console.error('[api/orders/[orderNumber]] GET error:', error)
    return apiError('Failed to fetch order details', 500, 'ORDER_ERROR')
  }
}

export async function handleOrderReorder(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`reorder_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many reorder requests.', 429, 'RATE_LIMITED')

  try {
    const { orderNumber } = await context.params
    const cleanOrderNumber = parseOrderNumber(orderNumber)
    if (!cleanOrderNumber) return apiError('Invalid order number', 400, 'INVALID_ORDER_NUMBER')

    const result = await buildReorderCartPayload(cleanOrderNumber, session.uid, session.phone)
    return apiSuccess(result)
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/orders/[orderNumber]/reorder] POST error:', error)
    return apiError('Failed to prepare reorder', 500, 'REORDER_ERROR')
  }
}

export async function handleOrderSubstitution(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`substitution_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many substitution requests.', 429, 'RATE_LIMITED')

  const bodyResult = await readBoundedJson(req, 8 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

  const parsed = substitutionApprovalSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid substitution response', 400, 'VALIDATION_ERROR')
  }

  try {
    const { orderNumber } = await context.params
    const cleanOrderNumber = parseOrderNumber(orderNumber)
    if (!cleanOrderNumber) return apiError('Invalid order number', 400, 'INVALID_ORDER_NUMBER')

    const substitutionRecord = await updateCustomerSubstitutionResponse({
      orderNumber: cleanOrderNumber,
      uid: session.uid,
      phone: session.phone,
      approved: parsed.data.approved,
      note: parsed.data.note,
    })
    return apiSuccess({ substitutionRecord })
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/orders/[orderNumber]/substitution] POST error:', error)
    return apiError('Failed to record substitution preference', 500, 'SUBSTITUTION_ERROR')
  }
}

export async function handleOrderTrackingGet(
  req: Request,
  context: { params: Promise<{ orderNumber: string }> },
): Promise<Response> {
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`track_${session.uid}_${ip}`, 30, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many tracking requests. Please wait a moment.', 429, 'RATE_LIMITED')

  try {
    const { orderNumber } = await context.params
    const cleanOrderNumber = parseOrderNumber(orderNumber)
    if (!cleanOrderNumber) return apiError('Invalid order number', 400, 'INVALID_ORDER_NUMBER')

    const tracking = await getCustomerOrderTracking(cleanOrderNumber, session.uid, session.phone)
    return apiSuccess(
      {
        tracking,
        ...tracking,
        trackingStatus: tracking.shipmentStatus,
        activities: tracking.trackingEvents,
      },
      200,
      { 'Cache-Control': 'no-store, private, max-age=0' },
    )
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/orders/[orderNumber]/track] GET error:', error)
    return apiError('Failed to retrieve order tracking', 500, 'TRACKING_ERROR')
  }
}

/* ----------------------------- Razorpay Payment ----------------------------- */

export async function handleRazorpayOrderCreate(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  if (session.phoneVerified === false) {
    return apiError('Please verify your mobile number before starting online payment.', 403, 'PHONE_NOT_VERIFIED')
  }
  if (session.isProfileComplete === false) {
    return apiError('Please complete your profile details before starting online payment.', 403, 'PROFILE_INCOMPLETE')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`rzp_order_${session.uid}_${ip}`, 15, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many payment attempts. Please wait.', 429, 'RATE_LIMITED')

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

  const parsed = razorpayCreateOrderSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid orderNumber', 400, 'VALIDATION_ERROR')
  }

  try {
    const razorpay = await createRazorpayOrderForExistingOrder({
      orderNumber: parsed.data.orderNumber,
      uid: session.uid,
    })
    return apiSuccess({ razorpay }, 200, { 'Cache-Control': 'no-store, private, max-age=0' })
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/payments/razorpay/order] POST error:', error)
    return apiError('Failed to start payment', 500, 'RAZORPAY_INIT_ERROR')
  }
}

export async function handleRazorpayVerify(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  if (session.phoneVerified === false) {
    return apiError('Please verify your mobile number before verifying payment.', 403, 'PHONE_NOT_VERIFIED')
  }
  if (session.isProfileComplete === false) {
    return apiError('Please complete your profile details before verifying payment.', 403, 'PROFILE_INCOMPLETE')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`rzp_verify_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many verification requests.', 429, 'RATE_LIMITED')

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

  const parsed = razorpayVerifySchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid verification payload', 400, 'VALIDATION_ERROR')
  }

  try {
    const result = await verifyAndCaptureRazorpayPayment({
      uid: session.uid,
      orderNumber: parsed.data.orderNumber,
      razorpayOrderId: parsed.data.razorpay_order_id,
      razorpayPaymentId: parsed.data.razorpay_payment_id,
      razorpaySignature: parsed.data.razorpay_signature,
    })
    return apiSuccess(
      {
        verified: true,
        alreadyPaid: result.alreadyPaid,
        order: result.order,
      },
      200,
      { 'Cache-Control': 'no-store, private, max-age=0' },
    )
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/payments/razorpay/verify] POST error:', error)
    return apiError('Failed to verify payment', 500, 'RAZORPAY_VERIFY_ERROR')
  }
}

/* ----------------------------- Reviews, Engagement & Upload ----------------------------- */

export async function handleReviewsPost(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')
  const session = await getCustomerSession(req)
  if (!session) return apiError('Please sign in to submit a review.', 401, 'UNAUTHORIZED')

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`review_submit_${session.uid}_${ip}`, 10, 15 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many review submissions. Please try again later.', 429, 'RATE_LIMITED')

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

  const rawBody =
    bodyResult.data && typeof bodyResult.data === 'object'
      ? { ...(bodyResult.data as Record<string, unknown>) }
      : {}
  if (typeof rawBody.imageUrl === 'string' && rawBody.imageUrl.trim() && !Array.isArray(rawBody.images)) {
    rawBody.images = [rawBody.imageUrl.trim()]
  }

  const parsed = reviewCreateSchema.safeParse(rawBody)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid review payload', 400, 'VALIDATION_ERROR')
  }

  try {
    const profile = await getCustomerProfile(session.uid, session.phone)
    const suppliedName =
      typeof rawBody.customerName === 'string' && rawBody.customerName.trim().length >= 2
        ? rawBody.customerName.trim().slice(0, 80)
        : ''
    const customerName = suppliedName || profile.name || session.name || 'Verified Customer'
    const review = await submitProductReview({
      uid: session.uid,
      customerName,
      ...parsed.data,
    })
    return apiSuccess({ review }, 201)
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/reviews] POST error:', error)
    return apiError('Failed to submit review', 500, 'REVIEWS_ERROR')
  }
}

export async function handleContactPost(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`contact_${ip}`, 6, 10 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many inquiry requests. Please message us on WhatsApp directly.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson<Record<string, unknown>>(req, 16 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

  if (typeof bodyResult.data?.website === 'string' && bodyResult.data.website.trim().length > 0) {
    return apiSuccess({ whatsappUrl: '' }, 201)
  }

  const parsed = contactInquirySchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid inquiry submission', 400, 'VALIDATION_ERROR')
  }

  try {
    await verifyTurnstileToken(bodyResult.data?.turnstileToken, ip)
    const result = await submitContactInquiry(parsed.data)
    return apiSuccess(result, 201)
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/contact] POST error:', error)
    return apiError('Failed to submit inquiry', 500, 'CONTACT_ERROR')
  }
}

export async function handleNewsletterPost(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`newsletter_${ip}`, 8, 10 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many subscription attempts. Please wait.', 429, 'RATE_LIMITED')

  const bodyResult = await readBoundedJson<Record<string, unknown>>(req, 8 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

  if (typeof bodyResult.data?.website === 'string' && bodyResult.data.website.trim().length > 0) {
    return apiSuccess({ subscription: null }, 201)
  }

  const parsed = newsletterSubscribeSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid newsletter contact', 400, 'VALIDATION_ERROR')
  }

  try {
    await verifyTurnstileToken(bodyResult.data?.turnstileToken, ip)
    const subscription = await subscribeNewsletter(parsed.data)
    return apiSuccess({ subscription }, 201)
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/newsletter] POST error:', error)
    return apiError('Failed to subscribe', 500, 'NEWSLETTER_ERROR')
  }
}

export async function handleNewsletterDelete(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')

  const session = await getCustomerSession(req)
  if (!session) return apiError('Unauthorized', 401, 'UNAUTHORIZED')

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`newsletter_unsub_${session.uid}_${ip}`, 10, 10 * 60 * 1000)
  if (!rl.allowed) return apiError('Too many unsubscribe attempts. Please wait.', 429, 'RATE_LIMITED')

  const bodyResult = await readBoundedJson(req, 4 * 1024)
  if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'VALIDATION_ERROR')

  const deleteParsed = z
    .object({ contact: z.string().trim().min(5).max(160) })
    .safeParse(bodyResult.data)
  if (!deleteParsed.success) {
    return apiError('Valid contact is required.', 400, 'VALIDATION_ERROR')
  }

  try {
    const rawContact = deleteParsed.data.contact
    const profile = await getCustomerProfile(session.uid, session.phone)
    const cleanTargetDigits = rawContact.replace(/\D/g, '').slice(-10)
    const sessionDigits = (session.phone || '').replace(/\D/g, '').slice(-10)
    const matchesPhone = Boolean(sessionDigits && cleanTargetDigits === sessionDigits)
    const matchesEmail = Boolean(
      profile.email && rawContact.toLowerCase() === profile.email.trim().toLowerCase(),
    )

    if (!matchesPhone && !matchesEmail) {
      return apiError('You can only unsubscribe your own verified contact details.', 403, 'FORBIDDEN')
    }

    const normalized = rawContact.includes('@') ? rawContact.toLowerCase() : `+91${cleanTargetDigits}`
    const result = await unsubscribeNewsletter(normalized)
    return apiSuccess(result)
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/newsletter] DELETE error:', error)
    return apiError('Failed to unsubscribe', 500, 'NEWSLETTER_ERROR')
  }
}

const serviceabilityQuerySchema = z.object({
  pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
  weightGrams: z.coerce.number().int().min(100).max(20_000).optional().default(500),
})

export async function handleShippingServiceability(req: Request): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`serviceability_${ip}`, 30, 5 * 60 * 1000, { localOnly: true })
  if (!rl.allowed) return apiError('Too many serviceability requests.', 429, 'RATE_LIMITED')

  const { searchParams } = new URL(req.url)
  const parsed = serviceabilityQuerySchema.safeParse(Object.fromEntries(searchParams.entries()))
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message || 'Invalid pincode', 400, 'VALIDATION_ERROR')
  }

  try {
    const result = await checkDeliveryServiceability(parsed.data.pincode, parsed.data.weightGrams)
    return apiSuccess({ serviceability: result })
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/shipping/serviceability] GET error:', error)
    return apiError('Unable to check serviceability right now', 500, 'SHIPPING_ERROR')
  }
}

const uploadPurposeSchema = z.enum(['product', 'category', 'banner', 'review'])
const UPLOAD_FOLDER_BY_PURPOSE = {
  product: 'bloom-blossom/products',
  category: 'bloom-blossom/categories',
  banner: 'bloom-blossom/banners',
  review: 'bloom-blossom/reviews',
} as const

async function authorizeUploadPurpose(
  req: Request,
  purpose: z.infer<typeof uploadPurposeSchema>,
  ip: string,
): Promise<Response | null> {
  if (purpose === 'review') {
    const customer = await getCustomerSession(req)
    if (!customer) return apiError('Sign in required to upload review photos.', 401, 'UNAUTHORIZED')
    const rl = await distributedRateLimit(`upload_review_${customer.uid}_${ip}`, 10, 5 * 60 * 1000)
    if (!rl.allowed) return apiError('Upload rate limit exceeded. Please wait.', 429, 'RATE_LIMITED')
    return null
  }

  if (!(await isAuthenticated(req))) {
    return apiError('Admin authorization required.', 401, 'UNAUTHORIZED')
  }
  const rl = await distributedRateLimit(`upload_admin_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) return apiError('Upload rate limit exceeded. Please wait.', 429, 'RATE_LIMITED')
  return null
}

async function readBoundedMultipartFormData(req: Request, maxBytes: number): Promise<FormData | null> {
  if (!req.body) return null
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        total += value.byteLength
        if (total > maxBytes) {
          await reader.cancel().catch(() => null)
          return null
        }
        chunks.push(value)
      }
    }
  } catch {
    return null
  }
  const combined = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }
  const contentType = req.headers.get('content-type') || ''
  return new Response(combined, { headers: { 'content-type': contentType } }).formData()
}

export async function handleUploadPost(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) return apiError('Forbidden', 403, 'FORBIDDEN')

  const declaredLength = Number(req.headers.get('content-length') || 0)
  if (Number.isFinite(declaredLength) && declaredLength > 8 * 1024 * 1024) {
    return apiError('Image payload must be under 5MB.', 413, 'IMAGE_TOO_LARGE')
  }
  const [customerSession, isAdminSession] = await Promise.all([
    getCustomerSession(req).catch(() => null),
    isAuthenticated(req).catch(() => false),
  ])
  if (!customerSession && !isAdminSession) {
    return apiError('Authentication required to upload images.', 401, 'UNAUTHORIZED')
  }

  const contentType = req.headers.get('content-type') || ''
  const ip = getClientIp(req.headers)

  try {
    let buffer: Buffer
    let purpose: z.infer<typeof uploadPurposeSchema>

    if (contentType.includes('multipart/form-data')) {
      const formData = await readBoundedMultipartFormData(req, 8 * 1024 * 1024)
      if (!formData) {
        return apiError('Image upload exceeds maximum allowed payload size.', 413, 'IMAGE_TOO_LARGE')
      }
      const parsedPurpose = uploadPurposeSchema.safeParse(String(formData.get('purpose') || 'product'))
      if (!parsedPurpose.success) return apiError('Invalid upload purpose.', 400, 'INVALID_PURPOSE')
      purpose = parsedPurpose.data
      const authErr = await authorizeUploadPurpose(req, purpose, ip)
      if (authErr) return authErr

      const file = formData.get('file')
      if (!(file instanceof File)) return apiError('Missing image file.', 400, 'MISSING_FILE')
      if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
        return apiError('Image file must be under 5MB.', 413, 'IMAGE_TOO_LARGE')
      }
      buffer = Buffer.from(await file.arrayBuffer())
    } else {
      const bodyResult = await readBoundedJson<{ purpose?: string; dataUrl?: string }>(
        req,
        8 * 1024 * 1024,
      )
      if (!bodyResult.ok) return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')

      const parsedPurpose = uploadPurposeSchema.safeParse(String(bodyResult.data.purpose || 'product'))
      if (!parsedPurpose.success) return apiError('Invalid upload purpose.', 400, 'INVALID_PURPOSE')
      purpose = parsedPurpose.data
      const authErr = await authorizeUploadPurpose(req, purpose, ip)
      if (authErr) return authErr

      if (typeof bodyResult.data.dataUrl !== 'string' || !bodyResult.data.dataUrl.trim()) {
        return apiError('Missing dataUrl image payload.', 400, 'MISSING_FILE')
      }
      buffer = validateDataUrlImage(bodyResult.data.dataUrl).buffer
    }

    const uploaded = await uploadValidatedBuffer(buffer, UPLOAD_FOLDER_BY_PURPOSE[purpose])
    return apiSuccess({ url: uploaded.secureUrl, publicId: uploaded.publicId })
  } catch (error) {
    if (error instanceof AppError) return apiError(error.message, error.status, error.code)
    console.error('[api/upload] POST error:', error)
    return apiError('Failed to upload image', 500, 'UPLOAD_ERROR')
  }
}
