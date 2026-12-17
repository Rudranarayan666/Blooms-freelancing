import { z } from 'zod'
import {
  CUSTOMER_COOKIE_NAME,
  CUSTOMER_SESSION_MAX_AGE,
  createCustomerSession,
  destroyCustomerSession,
  getCustomerSession,
} from '@/backend/auth/customer-auth'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { UserModel } from '@/backend/database/models'
import { AppError, apiError, apiSuccess, jsonResponse } from '@/backend/http/api-response'
import { serializeCookie } from '@/backend/http/request-context'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import {
  completeProfileSchema,
  customerAddressInputSchema,
  customerAddressPatchSchema,
  customerProfileUpdateSchema,
} from '@/backend/validation/schemas'
import {
  addCustomerAddress,
  completeCustomerProfile,
  deleteCustomerAddress,
  getCustomerProfile,
  recordCustomerBrowsingView,
  updateCustomerAddress,
  updateCustomerProfile,
} from '@/backend/customers/customer-service'
import {
  deleteCustomerAccountAndData,
  getOrdersByCustomer,
  getSavedAddresses,
  updateCustomerProfileAndAddresses,
} from '@/backend/orders/order-service'

const isProd = () => process.env.NODE_ENV === 'production'

const legacyProfileAddressesSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  addresses: z
    .array(
      z.object({
        label: z.string().trim().max(40).optional().default('Delivery Address'),
        recipientName: z.string().trim().max(100).optional(),
        recipientPhone: z.string().trim().max(20).optional(),
        address: z.string().trim().min(5, 'Address too short').max(400),
        addressLine2: z.string().trim().max(200).optional(),
        landmark: z.string().trim().max(160).optional(),
        city: z.string().trim().min(2, 'City is required').max(80),
        state: z.string().trim().max(80).optional(),
        pincode: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
        deliveryInstructions: z.string().trim().max(300).optional(),
        isDefault: z.boolean().optional(),
      }),
    )
    .max(5),
})

const viewRecordSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9-]{1,120}$/),
  category: z.string().trim().max(120).optional().default(''),
})

export async function handleAccountOverviewGet(req: Request): Promise<Response> {
  const session = await getCustomerSession(req)
  if (!session) {
    return apiSuccess(
      { authenticated: false, session: null, profile: null, orders: [] },
      200,
      { 'Cache-Control': 'no-store, private, max-age=0' },
    )
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`account_overview_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many account requests. Please wait a moment.', 429, 'RATE_LIMITED')
  }

  try {
    const [profile, orders] = await Promise.all([
      getCustomerProfile(session.uid, session.phone),
      getOrdersByCustomer(session.uid, session.phone),
    ])

    return apiSuccess(
      { authenticated: true, session, profile, orders },
      200,
      { 'Cache-Control': 'no-store, private, max-age=0' },
    )
  } catch (error) {
    console.error('[api/account/overview] GET error:', error)
    return apiError('Failed to load account details', 500, 'ACCOUNT_OVERVIEW_ERROR')
  }
}

export async function handleCustomerProfileGet(req: Request): Promise<Response> {
  const session = await getCustomerSession(req)
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`customer_profile_get_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many profile requests.', 429, 'RATE_LIMITED')
  }
  try {
    const profile = await getCustomerProfile(session.uid, session.phone)
    return apiSuccess({ profile }, 200, { 'Cache-Control': 'no-store, private, max-age=0' })
  } catch (error) {
    console.error('[api/customer/profile] GET error:', error)
    return apiError('Failed to fetch profile', 500, 'PROFILE_ERROR')
  }
}

export async function handleCustomerProfilePatch(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession(req)
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`customer_profile_patch_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many profile update requests.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = customerProfileUpdateSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid profile update',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const profile = await updateCustomerProfile(session.uid, session.phone, parsed.data)
    return apiSuccess({ profile })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/customer/profile] PATCH error:', error)
    return apiError('Failed to update profile', 500, 'PROFILE_ERROR')
  }
}

export async function handleCompleteProfile(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }

  const session = await getCustomerSession(req)
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  if (session.phoneVerified === false) {
    return apiError('Please verify your mobile number first.', 403, 'PHONE_NOT_VERIFIED')
  }

  const contentType = req.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('application/json')) {
    return apiError('Content-Type must be application/json', 415, 'UNSUPPORTED_MEDIA_TYPE')
  }

  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`complete_profile_${session.uid}_${ip}`, 15, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many profile requests. Please wait a moment.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = completeProfileSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Please complete your name and default delivery address.',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const profile = await completeCustomerProfile(session.uid, session.phone, parsed.data)
    await connectToDatabase()
    const userDoc = await UserModel.findOne({ uid: session.uid })
      .select('tokenVersion sessionVersion phoneVerified email googleEmail')
      .lean<{
        tokenVersion?: number
        sessionVersion?: number
        phoneVerified?: boolean
        email?: string
        googleEmail?: string
      }>()

    const resolvedEmail = profile.email || userDoc?.email || userDoc?.googleEmail
    const token = await createCustomerSession({
      uid: session.uid,
      phone: profile.phone,
      ...(resolvedEmail ? { email: resolvedEmail } : {}),
      ...(profile.name ? { name: profile.name } : {}),
      phoneVerified: Boolean(userDoc?.phoneVerified && profile.phone),
      isProfileComplete: true,
      tokenVersion: typeof userDoc?.tokenVersion === 'number' ? userDoc.tokenVersion : 1,
      sessionVersion: typeof userDoc?.sessionVersion === 'number' ? userDoc.sessionVersion : 1,
    })

    return jsonResponse(
      { ok: true, profile },
      {
        headers: {
          'Set-Cookie': serializeCookie(CUSTOMER_COOKIE_NAME, token, {
            httpOnly: true,
            secure: isProd(),
            sameSite: 'lax',
            path: '/',
            maxAge: CUSTOMER_SESSION_MAX_AGE,
          }),
        },
      },
    )
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/customer/complete-profile] POST error:', (error as Error)?.message || 'unknown')
    return jsonResponse({ error: 'Failed to save profile' }, { status: 500 })
  }
}

export async function handleAddressesGet(req: Request): Promise<Response> {
  const session = await getCustomerSession(req)
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`customer_addr_get_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many address requests.', 429, 'RATE_LIMITED')
  }
  try {
    const addresses = await getSavedAddresses(session.uid)
    return apiSuccess({ addresses }, 200, { 'Cache-Control': 'no-store, private, max-age=0' })
  } catch (error) {
    console.error('[api/customer/addresses] GET error:', error)
    return apiError('Failed to load addresses', 500, 'ADDRESS_ERROR')
  }
}

export async function handleAddressesPost(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession(req)
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`customer_addr_post_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many address update requests.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = customerAddressInputSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid address input',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const addresses = await addCustomerAddress(session.uid, session.phone, parsed.data)
    return apiSuccess({ addresses }, 201)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/customer/addresses] POST error:', error)
    return apiError('Failed to save address', 500, 'ADDRESS_ERROR')
  }
}

export async function handleAddressPatch(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession(req)
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`customer_addr_patch_${session.uid}_${ip}`, 25, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many address update requests.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = customerAddressPatchSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid address update',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const { id } = await context.params
    const addresses = await updateCustomerAddress(session.uid, id, parsed.data)
    return apiSuccess({ addresses })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/customer/addresses/[id]] PATCH error:', error)
    return apiError('Failed to update address', 500, 'ADDRESS_ERROR')
  }
}

export async function handleAddressDelete(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession(req)
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`customer_addr_delete_${session.uid}_${ip}`, 25, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many address deletion requests.', 429, 'RATE_LIMITED')
  }

  try {
    const { id } = await context.params
    const addresses = await deleteCustomerAddress(session.uid, id)
    return apiSuccess({ addresses })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/customer/addresses/[id]] DELETE error:', error)
    return apiError('Failed to delete address', 500, 'ADDRESS_ERROR')
  }
}

export async function handlePersonalisationGet(req: Request): Promise<Response> {
  const session = await getCustomerSession(req)
  if (!session) {
    return apiSuccess({ browsingHistory: [] })
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`pers_get_${session.uid}_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many requests', 429, 'RATE_LIMITED')
  }
  const profile = await getCustomerProfile(session.uid, session.phone)
  return apiSuccess({ browsingHistory: profile.browsingHistory ?? [] })
}

export async function handlePersonalisationPost(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession(req)
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`pers_post_${session.uid}_${ip}`, 40, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Rate limited', 429, 'RATE_LIMITED')
  }
  const body = await readBoundedJson(req, 4096)
  if (!body.ok) {
    return apiError(body.error, body.status, 'INVALID_BODY')
  }
  const parsed = viewRecordSchema.safeParse(body.data)
  if (!parsed.success) {
    return apiError('Invalid product slug', 400, 'VALIDATION_ERROR')
  }
  const history = await recordCustomerBrowsingView(
    session.uid,
    parsed.data.slug,
    parsed.data.category,
  )
  return apiSuccess({ browsingHistory: history })
}

export async function handleLegacyAccountProfilePost(req: Request): Promise<Response> {
  try {
    if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
      return jsonResponse({ error: 'Forbidden' }, { status: 403 })
    }

    const session = await getCustomerSession(req)
    if (!session) {
      return jsonResponse({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!isDbEnabled()) {
      return jsonResponse(
        { error: 'Profile database is not configured right now.' },
        { status: 503 },
      )
    }

    const ip = getClientIp(req.headers)
    const rl = await distributedRateLimit(`profile_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
    if (!rl.allowed) {
      return jsonResponse({ error: 'Too many requests. Please wait a moment.' }, { status: 429 })
    }

    const bodyResult = await readBoundedJson(req, 32 * 1024)
    if (!bodyResult.ok) {
      return jsonResponse({ error: bodyResult.error }, { status: bodyResult.status })
    }

    const parsed = legacyProfileAddressesSchema.safeParse(bodyResult.data)
    if (!parsed.success) {
      return jsonResponse(
        { error: parsed.error.issues[0]?.message || 'Invalid profile data' },
        { status: 400 },
      )
    }

    await updateCustomerProfileAndAddresses(
      session.uid,
      session.phone,
      parsed.data.name,
      parsed.data.addresses,
    )

    return jsonResponse({ ok: true })
  } catch (err) {
    console.error('[account/profile] error:', err)
    return jsonResponse({ error: 'Failed to update profile' }, { status: 500 })
  }
}

export async function handleAccountDelete(req: Request): Promise<Response> {
  try {
    if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
      return jsonResponse({ error: 'Forbidden' }, { status: 403 })
    }

    const session = await getCustomerSession(req)
    if (!session) {
      return jsonResponse({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!isDbEnabled()) {
      return jsonResponse(
        { error: 'Database is not configured right now.' },
        { status: 503 },
      )
    }

    const ip = getClientIp(req.headers)
    const rl = await distributedRateLimit(`account_delete_${session.uid}_${ip}`, 3, 60 * 60 * 1000)
    if (!rl.allowed) {
      return jsonResponse(
        { error: 'Too many requests. Please wait before trying again.' },
        { status: 429 },
      )
    }

    const result = await deleteCustomerAccountAndData(session.uid, session.phone)
    await destroyCustomerSession()

    return jsonResponse(
      { ok: true, ...result },
      {
        headers: {
          'Set-Cookie': serializeCookie(CUSTOMER_COOKIE_NAME, '', {
            httpOnly: true,
            secure: isProd(),
            sameSite: 'lax',
            path: '/',
            maxAge: 0,
          }),
        },
      },
    )
  } catch (err) {
    console.error('[account/delete] error:', err)
    return jsonResponse({ error: 'Failed to delete account data' }, { status: 500 })
  }
}
