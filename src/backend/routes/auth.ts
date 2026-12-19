import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import {
  emailForgotPasswordSchema,
  emailLoginSchema,
  emailResendSchema,
  emailResetPasswordSchema,
  emailSignupSchema,
  emailVerifySignupSchema,
  otpResendSchema,
  otpSendSchema,
  otpVerifySchema,
} from '@/backend/validation/schemas'
import {
  type AuthenticatedEmailIdentity,
  completePasswordReset,
  loginWithEmailPassword,
  resendEmailOtp,
  startEmailSignup,
  startPasswordReset,
  verifyEmailSignup,
} from '@/backend/auth/email-auth'
import {
  getOtpProvider,
  hashIndianPhone,
  maskIndianPhone,
  normalizeIndianE164,
} from '@/backend/auth/otp-provider'
import {
  OAUTH_TX_COOKIE_NAME,
  OAUTH_TX_TTL_SECONDS,
  PENDING_GOOGLE_LINK_COOKIE_NAME,
  type PendingGoogleLinkClaims,
  completeGoogleOAuthCallback,
  sanitizeRelativeReturnTo,
  startGoogleOAuthTransaction,
  verifyPendingGoogleLinkToken,
} from '@/backend/auth/google-oidc'
import {
  resolveGoogleSignInIdentity,
  resolveVerifiedPhoneIdentity,
} from '@/backend/auth/customer-identity'
import {
  CUSTOMER_COOKIE_NAME,
  CUSTOMER_SESSION_MAX_AGE,
  createCustomerSession,
  destroyCustomerSession,
  getCustomerSession,
  logoutAllCustomerSessions,
  reactivateCustomerSubject,
} from '@/backend/auth/customer-auth'
import { logAuthEvent, maskEmailAddress } from '@/backend/auth/auth-audit'
import { getAppUrl } from '@/backend/config/env'
import { AppError, jsonResponse, redirectResponse } from '@/backend/http/api-response'
import { getRequestCookie, serializeCookie } from '@/backend/http/request-context'

const isProd = () => process.env.NODE_ENV === 'production'

export async function handleOtpSend(req: Request): Promise<Response> {
  try {
    if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
      return jsonResponse({ error: 'Forbidden' }, { status: 403 })
    }

    const contentType = req.headers.get('content-type') || ''
    if (!contentType.toLowerCase().includes('application/json')) {
      return jsonResponse({ error: 'Unsupported Content-Type' }, { status: 415 })
    }

    const bodyResult = await readBoundedJson(req, 8 * 1024)
    if (!bodyResult.ok) {
      return jsonResponse({ error: bodyResult.error }, { status: bodyResult.status })
    }

    const parsed = otpSendSchema.safeParse(bodyResult.data)
    if (!parsed.success) {
      return jsonResponse(
        { error: parsed.error.issues[0]?.message || 'Enter a valid 10-digit Indian mobile number.' },
        { status: 400 },
      )
    }

    const e164 = normalizeIndianE164(parsed.data.phone)
    if (!e164) {
      return jsonResponse(
        { error: 'Please enter a valid 10-digit Indian mobile number (+91, starting 6-9).' },
        { status: 400 },
      )
    }

    const pendingCookie = getRequestCookie(PENDING_GOOGLE_LINK_COOKIE_NAME, req)
    let pendingClaims = null
    if (pendingCookie) {
      pendingClaims = await verifyPendingGoogleLinkToken(pendingCookie)
      if (!pendingClaims) {
        return jsonResponse(
          {
            error: 'Your Google link session expired. Please sign in with Google again.',
            code: 'PENDING_LINK_INVALID',
          },
          {
            status: 401,
            headers: {
              'Set-Cookie': serializeCookie(PENDING_GOOGLE_LINK_COOKIE_NAME, '', {
                httpOnly: true,
                secure: isProd(),
                sameSite: 'lax',
                path: '/',
                maxAge: 0,
              }),
            },
          },
        )
      }
    }

    const ip = getClientIp(req.headers)
    const result = await getOtpProvider().sendOtp({
      e164Phone: e164,
      ip,
      turnstileToken: parsed.data.turnstileToken,
      purpose: pendingClaims ? 'google-link' : 'login',
      pendingLinkId: pendingClaims?.pendingId,
    })

    return jsonResponse(
      {
        ok: true,
        cooldownSeconds: result.cooldownSeconds,
        expiresInSeconds: result.expiresInSeconds,
      },
      { status: 200 },
    )
  } catch (error) {
    if (error instanceof AppError) {
      return jsonResponse({ error: error.message, code: error.code }, { status: error.status })
    }
    console.error('[auth/otp/send] error:', (error as Error)?.message || 'unknown')
    return jsonResponse({ error: 'Unable to send OTP right now.' }, { status: 500 })
  }
}

export async function handleOtpResend(req: Request): Promise<Response> {
  try {
    if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
      return jsonResponse({ error: 'Forbidden' }, { status: 403 })
    }

    const contentType = req.headers.get('content-type') || ''
    if (!contentType.toLowerCase().includes('application/json')) {
      return jsonResponse({ error: 'Unsupported Content-Type' }, { status: 415 })
    }

    const bodyResult = await readBoundedJson(req, 8 * 1024)
    if (!bodyResult.ok) {
      return jsonResponse({ error: bodyResult.error }, { status: bodyResult.status })
    }

    const parsed = otpResendSchema.safeParse(bodyResult.data)
    if (!parsed.success) {
      return jsonResponse(
        { error: parsed.error.issues[0]?.message || 'Invalid resend request.' },
        { status: 400 },
      )
    }

    const e164 = normalizeIndianE164(parsed.data.phone)
    if (!e164) {
      return jsonResponse(
        { error: 'Please enter a valid 10-digit Indian mobile number (+91, starting 6-9).' },
        { status: 400 },
      )
    }

    const ip = getClientIp(req.headers)
    const result = await getOtpProvider().resendOtp({
      e164Phone: e164,
      ip,
      channel: parsed.data.channel,
      turnstileToken: parsed.data.turnstileToken,
    })

    return jsonResponse(
      {
        ok: true,
        cooldownSeconds: result.cooldownSeconds,
        expiresInSeconds: result.expiresInSeconds,
      },
      { status: 200 },
    )
  } catch (error) {
    if (error instanceof AppError) {
      return jsonResponse({ error: error.message, code: error.code }, { status: error.status })
    }
    console.error('[auth/otp/resend] error:', (error as Error)?.message || 'unknown')
    return jsonResponse({ error: 'Unable to resend OTP right now.' }, { status: 500 })
  }
}

export async function handleOtpVerify(req: Request): Promise<Response> {
  let clearPendingCookie = false

  try {
    if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
      return jsonResponse({ error: 'Forbidden' }, { status: 403 })
    }

    const contentType = req.headers.get('content-type') || ''
    if (!contentType.toLowerCase().includes('application/json')) {
      return jsonResponse({ error: 'Unsupported Content-Type' }, { status: 415 })
    }

    const bodyResult = await readBoundedJson(req, 8 * 1024)
    if (!bodyResult.ok) {
      return jsonResponse({ error: bodyResult.error }, { status: bodyResult.status })
    }

    const parsed = otpVerifySchema.safeParse(bodyResult.data)
    if (!parsed.success) {
      return jsonResponse(
        { error: parsed.error.issues[0]?.message || 'Enter a valid mobile number and 6-digit OTP.' },
        { status: 400 },
      )
    }

    const e164 = normalizeIndianE164(parsed.data.phone)
    if (!e164) {
      return jsonResponse(
        { error: 'Please enter a valid 10-digit Indian mobile number (+91, starting 6-9).' },
        { status: 400 },
      )
    }

    const pendingCookie = getRequestCookie(PENDING_GOOGLE_LINK_COOKIE_NAME, req)
    let pendingClaims: PendingGoogleLinkClaims | null = null
    if (pendingCookie) {
      pendingClaims = await verifyPendingGoogleLinkToken(pendingCookie)
      if (!pendingClaims) {
        return jsonResponse(
          {
            error: 'Your Google linking session expired or is invalid. Please sign in with Google again.',
            code: 'PENDING_LINK_INVALID',
          },
          {
            status: 401,
            headers: {
              'Set-Cookie': serializeCookie(PENDING_GOOGLE_LINK_COOKIE_NAME, '', {
                httpOnly: true,
                secure: isProd(),
                sameSite: 'lax',
                path: '/',
                maxAge: 0,
              }),
            },
          },
        )
      }
      clearPendingCookie = true
    }

    const ip = getClientIp(req.headers)
    const otpVerification = await getOtpProvider().verifyOtp(e164, parsed.data.otp, ip)

    if (
      otpVerification.pendingLinkId &&
      (!pendingClaims || otpVerification.pendingLinkId !== pendingClaims.pendingId)
    ) {
      throw new AppError(
        'Google linking confirmation mismatch. Please restart sign-in.',
        401,
        'PENDING_LINK_INVALID',
      )
    }

    const existingSession = await getCustomerSession(req).catch(() => null)
    const identity = await resolveVerifiedPhoneIdentity({
      e164Phone: e164,
      pendingGoogleLink: pendingClaims,
      signedInUid: existingSession?.uid ?? null,
      ip,
    })

    if (identity.isNewUser) {
      await reactivateCustomerSubject(identity.uid)
    }

    const token = await createCustomerSession({
      uid: identity.uid,
      phone: identity.phone,
      ...(identity.email ? { email: identity.email } : {}),
      ...(identity.name ? { name: identity.name } : {}),
      phoneVerified: true,
      isProfileComplete: identity.isProfileComplete,
      sessionVersion: identity.sessionVersion,
      tokenVersion: identity.sessionVersion,
    })

    await logAuthEvent({
      event: 'login_success',
      uid: identity.uid,
      phoneMasked: maskIndianPhone(identity.phone),
      phoneHash: hashIndianPhone(e164),
      ip,
      metadata: {
        newUser: identity.isNewUser,
        isProfileComplete: identity.isProfileComplete,
        googleLinked: identity.googleLinked,
      },
    })

    const headers = new Headers({
      'Cache-Control': 'no-store, private, max-age=0',
    })
    headers.append(
      'Set-Cookie',
      serializeCookie(CUSTOMER_COOKIE_NAME, token, {
        httpOnly: true,
        secure: isProd(),
        sameSite: 'lax',
        path: '/',
        maxAge: CUSTOMER_SESSION_MAX_AGE,
      }),
    )
    if (clearPendingCookie) {
      headers.append(
        'Set-Cookie',
        serializeCookie(PENDING_GOOGLE_LINK_COOKIE_NAME, '', {
          httpOnly: true,
          secure: isProd(),
          sameSite: 'lax',
          path: '/',
          maxAge: 0,
        }),
      )
    }

    return jsonResponse(
      {
        ok: true,
        success: true,
        needsOnboarding: !identity.isProfileComplete,
        needsProfileCompletion: !identity.isProfileComplete,
        isProfileComplete: identity.isProfileComplete,
        googleLinked: identity.googleLinked,
        phoneVerified: true,
        user: {
          uid: identity.uid,
          phone: identity.phone,
          phoneVerified: true,
          name: identity.name,
          firstName: identity.firstName,
          email: identity.email,
          isProfileComplete: identity.isProfileComplete,
        },
      },
      { status: 200, headers },
    )
  } catch (error) {
    if (error instanceof AppError) {
      const headers = new Headers()
      if (
        clearPendingCookie &&
        (error.code === 'GOOGLE_LINK_CONFLICT' || error.code === 'PENDING_LINK_INVALID')
      ) {
        headers.append(
          'Set-Cookie',
          serializeCookie(PENDING_GOOGLE_LINK_COOKIE_NAME, '', {
            httpOnly: true,
            secure: isProd(),
            sameSite: 'lax',
            path: '/',
            maxAge: 0,
          }),
        )
      }
      return jsonResponse({ error: error.message, code: error.code }, { status: error.status, headers })
    }
    console.error('[auth/otp/verify] error:', (error as Error)?.message || 'unknown')
    return jsonResponse({ error: 'Unable to verify OTP right now.' }, { status: 500 })
  }
}

export async function handleGoogleStart(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const returnTo = sanitizeRelativeReturnTo(url.searchParams.get('returnTo'))
  const ip = getClientIp(req.headers)

  try {
    const rl = await distributedRateLimit(`google_oauth_start_${ip}`, 20, 15 * 60 * 1000, {
      failClosedInProd: true,
    })
    if (!rl.allowed) {
      const errUrl = new URL('/account', getAppUrl())
      errUrl.searchParams.set('authError', 'Too many sign-in attempts. Please wait a few minutes.')
      return redirectResponse(errUrl)
    }

    const { authorizeUrl, txCookieToken } = await startGoogleOAuthTransaction({
      returnTo,
      ip,
    })

    const res = redirectResponse(authorizeUrl)
    const headers = new Headers(res.headers)
    headers.append(
      'Set-Cookie',
      serializeCookie(OAUTH_TX_COOKIE_NAME, txCookieToken, {
        httpOnly: true,
        secure: isProd(),
        sameSite: 'lax',
        path: '/api/auth/google',
        maxAge: OAUTH_TX_TTL_SECONDS,
      }),
    )
    return new Response(null, { status: 307, headers })
  } catch (err) {
    const fallbackUrl = new URL('/account', getAppUrl())
    fallbackUrl.searchParams.set(
      'authError',
      err instanceof AppError ? err.message : 'Google Sign-In is unavailable right now.',
    )
    return redirectResponse(fallbackUrl)
  }
}

export async function handleGoogleCallback(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  const oauthError = url.searchParams.get('error')
  const ip = getClientIp(req.headers)
  const baseUrl = getAppUrl()

  const clearTx = (res: Response): Response => {
    const headers = new Headers(res.headers)
    headers.append(
      'Set-Cookie',
      serializeCookie(OAUTH_TX_COOKIE_NAME, '', {
        httpOnly: true,
        secure: isProd(),
        sameSite: 'lax',
        path: '/api/auth/google',
        maxAge: 0,
      }),
    )
    return new Response(res.body, { status: res.status, headers })
  }

  if (oauthError) {
    await logAuthEvent({
      event: 'google_auth_rejected',
      ip,
      reason: 'Provider returned error or user cancelled consent',
    })
    const errUrl = new URL('/account', baseUrl)
    errUrl.searchParams.set('authError', 'Google Sign-In was cancelled or rejected.')
    return clearTx(redirectResponse(errUrl))
  }

  try {
    const txCookieToken = getRequestCookie(OAUTH_TX_COOKIE_NAME, req)
    const verified = await completeGoogleOAuthCallback({
      txCookieToken,
      code,
      state,
      ip,
    })

    const targetPath = sanitizeRelativeReturnTo(verified.returnTo)
    const identity = await resolveGoogleSignInIdentity({
      googleSub: verified.googleSub,
      googleEmail: verified.googleEmail,
      googleName: verified.googleName,
      ip,
    })

    if (identity.isNewUser) {
      await reactivateCustomerSubject(identity.uid)
    }

    const sessionToken = await createCustomerSession({
      uid: identity.uid,
      phone: identity.phone || null,
      ...(identity.email ? { email: identity.email } : {}),
      ...(identity.name ? { name: identity.name } : {}),
      phoneVerified: identity.phoneVerified,
      isProfileComplete: identity.isProfileComplete,
      sessionVersion: identity.sessionVersion,
      tokenVersion: identity.sessionVersion,
    })

    await logAuthEvent({
      event: 'login_success',
      uid: identity.uid,
      emailMasked: maskEmailAddress(identity.email || verified.googleEmail),
      ip,
      metadata: {
        method: 'google',
        newUser: identity.isNewUser,
        phoneVerified: identity.phoneVerified,
        isProfileComplete: identity.isProfileComplete,
      },
    })

    const dest =
      !identity.isProfileComplete && identity.phoneVerified
        ? new URL('/account?auth=complete-profile', baseUrl)
        : new URL(targetPath, baseUrl)
    const res = redirectResponse(dest)
    const headers = new Headers(res.headers)
    headers.append(
      'Set-Cookie',
      serializeCookie(CUSTOMER_COOKIE_NAME, sessionToken, {
        httpOnly: true,
        secure: isProd(),
        sameSite: 'lax',
        path: '/',
        maxAge: CUSTOMER_SESSION_MAX_AGE,
      }),
    )
    headers.append(
      'Set-Cookie',
      serializeCookie(PENDING_GOOGLE_LINK_COOKIE_NAME, '', {
        httpOnly: true,
        secure: isProd(),
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
      }),
    )
    return clearTx(new Response(null, { status: 307, headers }))
  } catch (err) {
    const errUrl = new URL('/account', baseUrl)
    errUrl.searchParams.set(
      'authError',
      err instanceof AppError
        ? err.message
        : 'Could not complete Google Sign-In. Please try again.',
    )
    return clearTx(redirectResponse(errUrl))
  }
}

export async function handleGooglePendingGet(req: Request): Promise<Response> {
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`google_pending_get_${ip}`, 60, 5 * 60 * 1000)
  if (!rl.allowed) {
    return jsonResponse({ error: 'Too many requests' }, { status: 429 })
  }
  const token = getRequestCookie(PENDING_GOOGLE_LINK_COOKIE_NAME, req)
  const claims = await verifyPendingGoogleLinkToken(token)
  if (!claims) {
    return jsonResponse({ hasPendingLink: false }, { headers: { 'Cache-Control': 'no-store' } })
  }
  return jsonResponse(
    {
      hasPendingLink: true,
      maskedEmail: maskEmailAddress(claims.googleEmail),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function handleGooglePendingCancel(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return jsonResponse({ error: 'Forbidden' }, { status: 403 })
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`google_pending_cancel_${ip}`, 30, 5 * 60 * 1000)
  if (!rl.allowed) {
    return jsonResponse({ error: 'Too many requests' }, { status: 429 })
  }
  return jsonResponse(
    { ok: true },
    {
      headers: {
        'Set-Cookie': serializeCookie(PENDING_GOOGLE_LINK_COOKIE_NAME, '', {
          httpOnly: true,
          secure: isProd(),
          sameSite: 'lax',
          path: '/',
          maxAge: 0,
        }),
      },
    },
  )
}

export async function handleCustomerLogout(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return jsonResponse({ error: 'Forbidden' }, { status: 403 })
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`auth_logout_${ip}`, 30, 5 * 60 * 1000)
  if (!rl.allowed) {
    return jsonResponse({ error: 'Too many requests' }, { status: 429 })
  }
  const session = await getCustomerSession(req).catch(() => null)
  await destroyCustomerSession()
  if (session?.uid) {
    await logAuthEvent({ event: 'logout', uid: session.uid, ip })
  }
  return jsonResponse(
    { ok: true, success: true },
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
}

export async function handleCustomerLogoutAll(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return jsonResponse({ error: 'Forbidden' }, { status: 403 })
  }
  const session = await getCustomerSession(req)
  if (!session) {
    return jsonResponse({ error: 'Unauthorized' }, { status: 401 })
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`auth_logout_all_${session.uid}_${ip}`, 10, 5 * 60 * 1000)
  if (!rl.allowed) {
    return jsonResponse({ error: 'Too many requests' }, { status: 429 })
  }
  await logoutAllCustomerSessions(session.uid, ip)
  return jsonResponse(
    { ok: true, success: true },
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
}

async function parseAuthJsonPost(req: Request): Promise<
  | { ok: true; data: unknown; ip: string }
  | { ok: false; response: Response }
> {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return { ok: false, response: jsonResponse({ error: 'Forbidden' }, { status: 403 }) }
  }
  const contentType = req.headers.get('content-type') || ''
  if (!contentType.toLowerCase().includes('application/json')) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Content-Type must be application/json' }, { status: 415 }),
    }
  }
  const bodyResult = await readBoundedJson(req, 8 * 1024)
  if (!bodyResult.ok) {
    return {
      ok: false,
      response: jsonResponse({ error: bodyResult.error }, { status: bodyResult.status }),
    }
  }
  return { ok: true, data: bodyResult.data, ip: getClientIp(req.headers) }
}

async function buildEmailSessionResponse(
  identity: AuthenticatedEmailIdentity,
  ip: string,
  method: 'email-signup' | 'email-password' | 'email-reset',
): Promise<Response> {
  if (identity.isNewUser) {
    await reactivateCustomerSubject(identity.uid)
  }

  const token = await createCustomerSession({
    uid: identity.uid,
    phone: identity.phone,
    email: identity.email,
    ...(identity.name ? { name: identity.name } : {}),
    phoneVerified: identity.phoneVerified,
    isProfileComplete: identity.isProfileComplete,
    sessionVersion: identity.sessionVersion,
    tokenVersion: identity.sessionVersion,
  })

  await logAuthEvent({
    event: 'login_success',
    uid: identity.uid,
    emailMasked: maskEmailAddress(identity.email),
    ip,
    metadata: {
      method,
      newUser: identity.isNewUser,
      phoneVerified: identity.phoneVerified,
      isProfileComplete: identity.isProfileComplete,
    },
  })

  const headers = new Headers({
    'Cache-Control': 'no-store, private, max-age=0',
  })
  headers.append(
    'Set-Cookie',
    serializeCookie(CUSTOMER_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isProd(),
      sameSite: 'lax',
      path: '/',
      maxAge: CUSTOMER_SESSION_MAX_AGE,
    }),
  )

  return jsonResponse(
    {
      ok: true,
      success: true,
      phoneVerified: identity.phoneVerified,
      isProfileComplete: identity.isProfileComplete,
      user: {
        uid: identity.uid,
        phone: identity.phone,
        phoneVerified: identity.phoneVerified,
        name: identity.name,
        firstName: identity.firstName,
        email: identity.email,
        isProfileComplete: identity.isProfileComplete,
      },
    },
    { headers },
  )
}

function handleEmailAuthError(routeTag: string, err: unknown): Response {
  if (err instanceof AppError) {
    return jsonResponse(
      {
        error: err.message,
        code: err.code,
      },
      { status: err.status },
    )
  }
  console.error(`[${routeTag}] error:`, (err as Error)?.message || 'unknown')
  return jsonResponse({ error: 'Authentication request failed. Please try again.' }, { status: 500 })
}

export async function handleEmailSignup(req: Request): Promise<Response> {
  const pre = await parseAuthJsonPost(req)
  if (!pre.ok) return pre.response

  const parsed = emailSignupSchema.safeParse(pre.data)
  if (!parsed.success) {
    return jsonResponse(
      {
        error: parsed.error.issues[0]?.message || 'Enter your name, valid email, and password.',
        code: 'VALIDATION_ERROR',
      },
      { status: 400 },
    )
  }

  if (parsed.data.consentAccepted !== true) {
    return jsonResponse(
      {
        error: 'Please accept the Terms & Conditions and Privacy Policy to continue.',
        code: 'CONSENT_REQUIRED',
      },
      { status: 400 },
    )
  }

  try {
    const result = await startEmailSignup({
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
      ip: pre.ip,
      turnstileToken: parsed.data.turnstileToken,
    })
    return jsonResponse(
      {
        ok: true,
        challengeId: result.challengeId,
        cooldownSeconds: result.cooldownSeconds,
        expiresInSeconds: result.expiresInSeconds,
      },
      { headers: { 'Cache-Control': 'no-store, private, max-age=0' } },
    )
  } catch (err) {
    return handleEmailAuthError('api/auth/email/signup', err)
  }
}

export async function handleEmailVerifySignup(req: Request): Promise<Response> {
  const pre = await parseAuthJsonPost(req)
  if (!pre.ok) return pre.response

  const parsed = emailVerifySignupSchema.safeParse(pre.data)
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Enter valid email and 6-digit OTP.', code: 'VALIDATION_ERROR' },
      { status: 400 },
    )
  }

  try {
    const identity = await verifyEmailSignup({
      email: parsed.data.email,
      otp: parsed.data.otp,
      ip: pre.ip,
    })
    return buildEmailSessionResponse(identity, pre.ip, 'email-signup')
  } catch (err) {
    return handleEmailAuthError('api/auth/email/verify-signup', err)
  }
}

export async function handleEmailResend(req: Request): Promise<Response> {
  const pre = await parseAuthJsonPost(req)
  if (!pre.ok) return pre.response

  const parsed = emailResendSchema.safeParse(pre.data)
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Invalid resend request.', code: 'VALIDATION_ERROR' },
      { status: 400 },
    )
  }

  try {
    const result = await resendEmailOtp({
      email: parsed.data.email,
      purpose: parsed.data.purpose,
      ip: pre.ip,
      turnstileToken: parsed.data.turnstileToken,
    })
    return jsonResponse(
      {
        ok: true,
        challengeId: result.challengeId,
        cooldownSeconds: result.cooldownSeconds,
        expiresInSeconds: result.expiresInSeconds,
      },
      { headers: { 'Cache-Control': 'no-store, private, max-age=0' } },
    )
  } catch (err) {
    return handleEmailAuthError('api/auth/email/resend', err)
  }
}

export async function handleEmailLogin(req: Request): Promise<Response> {
  const pre = await parseAuthJsonPost(req)
  if (!pre.ok) return pre.response

  const parsed = emailLoginSchema.safeParse(pre.data)
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Enter your email and password.', code: 'VALIDATION_ERROR' },
      { status: 400 },
    )
  }

  try {
    const identity = await loginWithEmailPassword({
      email: parsed.data.email,
      password: parsed.data.password,
      ip: pre.ip,
      turnstileToken: parsed.data.turnstileToken,
    })
    return buildEmailSessionResponse(identity, pre.ip, 'email-password')
  } catch (err) {
    return handleEmailAuthError('api/auth/email/login', err)
  }
}

export async function handleEmailForgotPassword(req: Request): Promise<Response> {
  const pre = await parseAuthJsonPost(req)
  if (!pre.ok) return pre.response

  const parsed = emailForgotPasswordSchema.safeParse(pre.data)
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Enter a valid email address.', code: 'VALIDATION_ERROR' },
      { status: 400 },
    )
  }

  try {
    const result = await startPasswordReset({
      email: parsed.data.email,
      ip: pre.ip,
      turnstileToken: parsed.data.turnstileToken,
    })
    return jsonResponse(
      {
        ok: true,
        cooldownSeconds: result.cooldownSeconds,
        expiresInSeconds: result.expiresInSeconds,
        message: 'If an email login account exists, a 6-digit reset code has been sent.',
      },
      { headers: { 'Cache-Control': 'no-store, private, max-age=0' } },
    )
  } catch (err) {
    return handleEmailAuthError('api/auth/email/forgot-password', err)
  }
}

export async function handleEmailResetPassword(req: Request): Promise<Response> {
  const pre = await parseAuthJsonPost(req)
  if (!pre.ok) return pre.response

  const parsed = emailResetPasswordSchema.safeParse(pre.data)
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message || 'Enter email, 6-digit OTP, and new password.', code: 'VALIDATION_ERROR' },
      { status: 400 },
    )
  }

  try {
    const identity = await completePasswordReset({
      email: parsed.data.email,
      otp: parsed.data.otp,
      newPassword: parsed.data.newPassword,
      ip: pre.ip,
    })
    return buildEmailSessionResponse(identity, pre.ip, 'email-reset')
  } catch (err) {
    return handleEmailAuthError('api/auth/email/reset-password', err)
  }
}
