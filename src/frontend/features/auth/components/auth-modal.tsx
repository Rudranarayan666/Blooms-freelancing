'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, Loader2, Mail, PhoneCall, Smartphone, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Checkbox } from '@/frontend/components/ui/checkbox'
import { TurnstileWidget, turnstileSiteKey } from '@/frontend/components/shared/turnstile-widget'
import { apiFetch, apiUrl } from '@/frontend/lib/api-client'
import { toast } from 'sonner'

const OTP_RESEND_COOLDOWN_SECONDS = 60
const OTP_EXPIRY_SECONDS = 300
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/

const initialGoogleOAuthEnabled =
  typeof process !== 'undefined' && process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === 'true'
const initialEmailAuthEnabled =
  typeof process === 'undefined' || process.env.NEXT_PUBLIC_EMAIL_AUTH_ENABLED !== 'false'
const voiceFallbackEnabled =
  typeof process !== 'undefined' && process.env.NEXT_PUBLIC_MSG91_VOICE_FALLBACK_ENABLED === 'true'

const hasLetterAndNumber = (value: string) => /[A-Za-z]/.test(value) && /\d/.test(value)

export type AuthSuccessInfo = {
  phoneVerified?: boolean
  isProfileComplete?: boolean
}

export function AuthModal({
  isOpen,
  onClose,
  onSuccess,
  initialStep = 'phone',
  mode = 'login',
}: {
  isOpen: boolean
  onClose: () => void
  onSuccess?: (info?: AuthSuccessInfo) => void
  initialStep?: 'phone' | 'profile'
  mode?: 'login' | 'verify-phone' | 'change-phone'
}) {
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(initialGoogleOAuthEnabled)
  const [emailAuthEnabled, setEmailAuthEnabled] = useState(initialEmailAuthEnabled)
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileReset, setTurnstileReset] = useState(0)
  const [agreedPolicy, setAgreedPolicy] = useState(false)

  const [authMethod, setAuthMethod] = useState<'phone' | 'email'>('phone')
  const [emailAction, setEmailAction] = useState<'login' | 'signup' | 'forgot'>('login')
  const [emailOtpPurpose, setEmailOtpPurpose] = useState<'signup' | 'reset'>('signup')
  const [authEmail, setAuthEmail] = useState('')
  const [authName, setAuthName] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [emailOtp, setEmailOtp] = useState('')

  const [pendingGoogleEmail, setPendingGoogleEmail] = useState<string | null>(null)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [addAddressNow, setAddAddressNow] = useState(false)
  const [address, setAddress] = useState('')
  const [addressLine2, setAddressLine2] = useState('')
  const [city, setCity] = useState('Thane')
  const [pincode, setPincode] = useState('')

  const [step, setStep] = useState<'phone' | 'otp' | 'email-otp' | 'profile'>(initialStep)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [expiryCountdown, setExpiryCountdown] = useState(OTP_EXPIRY_SECONDS)

  const otpInputRef = useRef<HTMLInputElement | null>(null)
  const emailOtpInputRef = useRef<HTMLInputElement | null>(null)
  const lastAutoSubmittedOtpRef = useRef<string>('')
  const lastAutoSubmittedEmailOtpRef = useRef<string>('')
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (!isOpen || step === 'profile') return
    let active = true
    apiFetch('/api/store-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((status: { googleOAuthEnabled?: boolean; emailAuthEnabled?: boolean } | null) => {
        if (!active || !status) return
        if (typeof status.googleOAuthEnabled === 'boolean') {
          setGoogleOAuthEnabled(status.googleOAuthEnabled)
        }
        if (typeof status.emailAuthEnabled === 'boolean') {
          setEmailAuthEnabled(status.emailAuthEnabled)
        }
      })
      .catch(() => null)
    apiFetch('/api/auth/google/pending')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { hasPendingLink?: boolean; maskedEmail?: string } | null) => {
        if (!active) return
        if (data?.hasPendingLink && data.maskedEmail) {
          setPendingGoogleEmail(data.maskedEmail)
        } else {
          setPendingGoogleEmail(null)
        }
      })
      .catch(() => null)
    return () => {
      active = false
    }
  }, [isOpen, step])

  useEffect(() => {
    if (step === 'otp') {
      lastAutoSubmittedOtpRef.current = ''
      setTimeout(() => otpInputRef.current?.focus(), 60)
    } else if (step === 'email-otp') {
      lastAutoSubmittedEmailOtpRef.current = ''
      setTimeout(() => emailOtpInputRef.current?.focus(), 60)
    }
  }, [step])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  useEffect(() => {
    if ((step !== 'otp' && step !== 'email-otp') || expiryCountdown <= 0) return
    const timer = window.setInterval(() => {
      setExpiryCountdown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [step, expiryCountdown])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  const submitVerifyCode = useCallback(
    async (code: string) => {
      const cleanPhone = phone.replace(/\D/g, '').slice(-10)
      if (!INDIAN_MOBILE_RE.test(cleanPhone) || code.length !== 6) return
      if (expiryCountdown <= 0) {
        setErrorMsg('Your OTP has expired. Please request a new OTP.')
        return
      }

      setLoading(true)
      setErrorMsg('')
      try {
        const res = await apiFetch('/api/auth/otp/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: cleanPhone, otp: code }),
        })
        const body = (await res.json().catch(() => null)) as {
          error?: string
          code?: string
          needsProfileCompletion?: boolean
          isProfileComplete?: boolean
          googleLinked?: boolean
        } | null

        if (!res.ok) {
          const msg = body?.error || 'Incorrect OTP. Please try again.'
          setErrorMsg(msg)
          toast.error(msg)
          if (body?.code === 'OTP_EXPIRED') {
            setExpiryCountdown(0)
          }
          if (body?.code === 'PENDING_LINK_INVALID' || body?.code === 'GOOGLE_LINK_CONFLICT') {
            setPendingGoogleEmail(null)
            setStep('phone')
          }
          return
        }

        setPendingGoogleEmail(null)
        window.dispatchEvent(new Event('bb-auth-change'))
        if (body?.needsProfileCompletion || body?.isProfileComplete === false) {
          setStep('profile')
          toast.success('Mobile verified! Add your name to complete your profile.')
        } else {
          toast.success(
            mode === 'change-phone'
              ? 'Mobile number updated & verified!'
              : mode === 'verify-phone'
                ? 'Mobile number verified!'
                : body?.googleLinked
                  ? 'Google account linked & signed in!'
                  : 'Successfully logged in!',
          )
          onClose()
          if (onSuccess) onSuccess({ phoneVerified: true, isProfileComplete: true })
          router.refresh()
        }
      } catch {
        const msg = 'We could not verify that code right now. Please try again.'
        setErrorMsg(msg)
        toast.error(msg)
      } finally {
        setLoading(false)
      }
    },
    [phone, expiryCountdown, mode, onClose, onSuccess, router],
  )

  useEffect(() => {
    if (
      step === 'otp' &&
      otp.length === 6 &&
      !loading &&
      expiryCountdown > 0 &&
      lastAutoSubmittedOtpRef.current !== otp
    ) {
      lastAutoSubmittedOtpRef.current = otp
      void submitVerifyCode(otp)
    }
  }, [step, otp, loading, expiryCountdown, submitVerifyCode])

  const submitEmailSignupOtp = useCallback(
    async (code: string) => {
      const cleanEmail = authEmail.trim().toLowerCase()
      if (!cleanEmail || code.length !== 6) return
      if (expiryCountdown <= 0) {
        setErrorMsg('This verification code has expired. Please tap Resend Code below.')
        return
      }
      setLoading(true)
      setErrorMsg('')
      try {
        const res = await apiFetch('/api/auth/email/verify-signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail, otp: code }),
        })
        const body = (await res.json().catch(() => null)) as {
          error?: string
          code?: string
          user?: { phoneVerified?: boolean; isProfileComplete?: boolean }
        } | null

        if (!res.ok) {
          const msg = body?.error || 'Incorrect verification code.'
          setErrorMsg(msg)
          toast.error(msg)
          if (body?.code === 'EMAIL_OTP_EXPIRED') {
            setExpiryCountdown(0)
          }
          return
        }

        window.dispatchEvent(new Event('bb-auth-change'))
        toast.success('Email verified & account created!')
        onClose()
        if (onSuccess) {
          onSuccess({
            phoneVerified: Boolean(body?.user?.phoneVerified),
            isProfileComplete: Boolean(body?.user?.isProfileComplete),
          })
        }
        router.refresh()
      } catch {
        const msg = 'We could not verify your email code right now. Please try again.'
        setErrorMsg(msg)
        toast.error(msg)
      } finally {
        setLoading(false)
      }
    },
    [authEmail, expiryCountdown, onClose, onSuccess, router],
  )

  useEffect(() => {
    if (
      step === 'email-otp' &&
      emailOtpPurpose === 'signup' &&
      emailOtp.length === 6 &&
      !loading &&
      expiryCountdown > 0 &&
      lastAutoSubmittedEmailOtpRef.current !== emailOtp
    ) {
      lastAutoSubmittedEmailOtpRef.current = emailOtp
      void submitEmailSignupOtp(emailOtp)
    }
  }, [step, emailOtpPurpose, emailOtp, loading, expiryCountdown, submitEmailSignupOtp])

  if (!isOpen) return null

  async function handleCancelGoogleLink() {
    await apiFetch('/api/auth/google/pending', { method: 'POST' }).catch(() => null)
    setPendingGoogleEmail(null)
    toast.info('Google linking cancelled.')
  }

  async function handleSendOtp(e?: React.FormEvent) {
    e?.preventDefault()
    const cleanPhone = phone.replace(/\D/g, '').slice(-10)
    if (!INDIAN_MOBILE_RE.test(cleanPhone)) {
      const msg = 'Enter a valid 10-digit Indian mobile number (starting with 6, 7, 8, or 9).'
      setErrorMsg(msg)
      toast.error(msg)
      return
    }
    if (turnstileSiteKey && !turnstileToken) {
      const msg = 'Please complete the quick security check first.'
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    setLoading(true)
    setErrorMsg('')
    try {
      const res = await apiFetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: cleanPhone,
          consentAccepted: agreedPolicy,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      })
      const body = (await res.json().catch(() => null)) as {
        error?: string
        code?: string
        cooldownSeconds?: number
        expiresInSeconds?: number
      } | null

      if (!res.ok) {
        if (body?.code === 'PENDING_LINK_INVALID') {
          setPendingGoogleEmail(null)
        }
        const msg = body?.error || 'Could not send OTP right now. Please try again.'
        setErrorMsg(msg)
        toast.error(msg)
        setTurnstileToken('')
        setTurnstileReset((c) => c + 1)
        return
      }

      setOtp('')
      setTurnstileToken('')
      setTurnstileReset((c) => c + 1)
      lastAutoSubmittedOtpRef.current = ''
      setStep('otp')
      setCooldown(body?.cooldownSeconds ?? OTP_RESEND_COOLDOWN_SECONDS)
      setExpiryCountdown(body?.expiresInSeconds ?? OTP_EXPIRY_SECONDS)
      toast.success('6-digit OTP sent to your mobile number.')
    } catch {
      const msg = 'Could not send OTP right now. Please check your connection and try again.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  async function handleResendOtp(channel: 'sms' | 'voice') {
    const cleanPhone = phone.replace(/\D/g, '').slice(-10)
    if (!INDIAN_MOBILE_RE.test(cleanPhone)) return
    if (turnstileSiteKey && !turnstileToken) {
      const msg = 'Please complete the quick security check below before resending.'
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    setLoading(true)
    setErrorMsg('')
    try {
      const res = await apiFetch('/api/auth/otp/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: cleanPhone,
          channel,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      })
      const body = (await res.json().catch(() => null)) as {
        error?: string
        cooldownSeconds?: number
        expiresInSeconds?: number
      } | null

      if (!res.ok) {
        const msg = body?.error || 'Unable to resend OTP right now.'
        setErrorMsg(msg)
        toast.error(msg)
        setTurnstileToken('')
        setTurnstileReset((c) => c + 1)
        return
      }

      setOtp('')
      setTurnstileToken('')
      setTurnstileReset((c) => c + 1)
      lastAutoSubmittedOtpRef.current = ''
      setCooldown(body?.cooldownSeconds ?? OTP_RESEND_COOLDOWN_SECONDS)
      setExpiryCountdown(body?.expiresInSeconds ?? OTP_EXPIRY_SECONDS)
      toast.success(
        channel === 'voice'
          ? 'Voice call with your OTP has been initiated.'
          : 'A fresh OTP has been sent via SMS.',
      )
    } catch {
      toast.error('Unable to resend OTP right now.')
    } finally {
      setLoading(false)
    }
  }

  async function handleEmailAuthSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cleanEmail = authEmail.trim().toLowerCase()
    if (!cleanEmail) {
      setErrorMsg('Enter a valid email address.')
      return
    }
    if (turnstileSiteKey && !turnstileToken) {
      const msg = 'Please complete the quick security check first.'
      setErrorMsg(msg)
      toast.error(msg)
      return
    }

    setLoading(true)
    setErrorMsg('')
    try {
      if (emailAction === 'login') {
        const res = await apiFetch('/api/auth/email/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanEmail,
            password: authPassword,
            ...(turnstileToken ? { turnstileToken } : {}),
          }),
        })
        const body = (await res.json().catch(() => null)) as {
          error?: string
          user?: { phoneVerified?: boolean; isProfileComplete?: boolean }
        } | null
        if (!res.ok) {
          const msg = body?.error || 'Invalid email or password.'
          setErrorMsg(msg)
          toast.error(msg)
          setTurnstileToken('')
          setTurnstileReset((c) => c + 1)
          return
        }
        window.dispatchEvent(new Event('bb-auth-change'))
        toast.success('Successfully signed in!')
        onClose()
        if (onSuccess) {
          onSuccess({
            phoneVerified: Boolean(body?.user?.phoneVerified),
            isProfileComplete: Boolean(body?.user?.isProfileComplete),
          })
        }
        router.refresh()
        return
      }

      if (emailAction === 'signup') {
        if (authName.trim().length < 2) {
          setErrorMsg('Enter your full name (at least 2 characters).')
          return
        }
        if (authPassword.length < 8 || !hasLetterAndNumber(authPassword)) {
          setErrorMsg('Password must be at least 8 characters with both letters and numbers.')
          return
        }
        const res = await apiFetch('/api/auth/email/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: authName.trim(),
            email: cleanEmail,
            password: authPassword,
            consentAccepted: agreedPolicy,
            ...(turnstileToken ? { turnstileToken } : {}),
          }),
        })
        const body = (await res.json().catch(() => null)) as {
          error?: string
          cooldownSeconds?: number
          expiresInSeconds?: number
        } | null
        if (!res.ok) {
          const msg = body?.error || 'Could not start email registration.'
          setErrorMsg(msg)
          toast.error(msg)
          setTurnstileToken('')
          setTurnstileReset((c) => c + 1)
          return
        }

        setEmailOtpPurpose('signup')
        setEmailOtp('')
        setTurnstileToken('')
        setTurnstileReset((c) => c + 1)
        lastAutoSubmittedEmailOtpRef.current = ''
        setCooldown(body?.cooldownSeconds ?? OTP_RESEND_COOLDOWN_SECONDS)
        setExpiryCountdown(body?.expiresInSeconds ?? OTP_EXPIRY_SECONDS)
        setStep('email-otp')
        toast.success('6-digit verification code sent to your email.')
        return
      }

      // Forgot password -> send reset OTP
      const res = await apiFetch('/api/auth/email/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      })
      const body = (await res.json().catch(() => null)) as {
        error?: string
        cooldownSeconds?: number
        expiresInSeconds?: number
      } | null
      if (!res.ok) {
        const msg = body?.error || 'Could not send reset code.'
        setErrorMsg(msg)
        toast.error(msg)
        setTurnstileToken('')
        setTurnstileReset((c) => c + 1)
        return
      }

      setEmailOtpPurpose('reset')
      setEmailOtp('')
      setNewPassword('')
      setTurnstileToken('')
      setTurnstileReset((c) => c + 1)
      lastAutoSubmittedEmailOtpRef.current = ''
      setCooldown(body?.cooldownSeconds ?? OTP_RESEND_COOLDOWN_SECONDS)
      setExpiryCountdown(body?.expiresInSeconds ?? OTP_EXPIRY_SECONDS)
      setStep('email-otp')
      toast.success('If an account matches that email, a 6-digit reset code is on its way.')
    } catch {
      const msg = 'Could not complete your request right now. Please check your connection and try again.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  async function handleResendEmailCode() {
    const cleanEmail = authEmail.trim().toLowerCase()
    if (!cleanEmail) return
    if (turnstileSiteKey && !turnstileToken) {
      const msg = 'Please complete the quick security check below before resending.'
      setErrorMsg(msg)
      toast.error(msg)
      return
    }
    setLoading(true)
    setErrorMsg('')
    try {
      const res = await apiFetch('/api/auth/email/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          purpose: emailOtpPurpose,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      })
      const body = (await res.json().catch(() => null)) as {
        error?: string
        cooldownSeconds?: number
        expiresInSeconds?: number
      } | null
      if (!res.ok) {
        const msg = body?.error || 'Unable to resend code right now.'
        setErrorMsg(msg)
        toast.error(msg)
        setTurnstileToken('')
        setTurnstileReset((c) => c + 1)
        return
      }
      setEmailOtp('')
      setTurnstileToken('')
      setTurnstileReset((c) => c + 1)
      lastAutoSubmittedEmailOtpRef.current = ''
      setCooldown(body?.cooldownSeconds ?? OTP_RESEND_COOLDOWN_SECONDS)
      setExpiryCountdown(body?.expiresInSeconds ?? OTP_EXPIRY_SECONDS)
      toast.success('Fresh 6-digit code sent to your email.')
    } catch {
      toast.error('Unable to resend email code right now.')
    } finally {
      setLoading(false)
    }
  }

  async function handleEmailResetSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (emailOtpPurpose === 'signup') {
      await submitEmailSignupOtp(emailOtp)
      return
    }
    const cleanEmail = authEmail.trim().toLowerCase()
    if (emailOtp.length !== 6) {
      setErrorMsg('Enter the 6-digit reset code.')
      return
    }
    if (expiryCountdown <= 0) {
      setErrorMsg('This reset code has expired. Please tap Resend Code below.')
      return
    }
    setLoading(true)
    setErrorMsg('')
    try {
      const res = await apiFetch('/api/auth/email/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          otp: emailOtp,
          newPassword,
        }),
      })
      const body = (await res.json().catch(() => null)) as {
        error?: string
        code?: string
        user?: { phoneVerified?: boolean; isProfileComplete?: boolean }
      } | null
      if (!res.ok) {
        const msg = body?.error || 'Could not reset password.'
        setErrorMsg(msg)
        toast.error(msg)
        if (body?.code === 'EMAIL_OTP_EXPIRED') {
          setExpiryCountdown(0)
        }
        return
      }
      window.dispatchEvent(new Event('bb-auth-change'))
      toast.success('Password updated & signed in!')
      onClose()
      if (onSuccess) {
        onSuccess({
          phoneVerified: Boolean(body?.user?.phoneVerified),
          isProfileComplete: Boolean(body?.user?.isProfileComplete),
        })
      }
      router.refresh()
    } catch {
      const msg = 'Could not update your password right now. Please try again.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  async function handleCompleteProfile(e: React.FormEvent) {
    e.preventDefault()
    if (!firstName.trim()) {
      setErrorMsg('First name is required.')
      return
    }
    if (addAddressNow && (address.trim().length < 5 || !city.trim() || !/^\d{6}$/.test(pincode.trim()))) {
      setErrorMsg('Enter a valid delivery address and 6-digit pincode, or uncheck to add later at checkout.')
      return
    }

    setLoading(true)
    setErrorMsg('')
    try {
      const res = await apiFetch('/api/customer/complete-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          ...(addAddressNow
            ? {
                address: {
                  label: 'Home',
                  address: address.trim(),
                  addressLine2: addressLine2.trim(),
                  city: city.trim(),
                  pincode: pincode.trim(),
                },
              }
            : {}),
        }),
      })
      const body = (await res.json().catch(() => null)) as { error?: string } | null
      if (!res.ok) {
        const msg = body?.error || 'Could not save profile details.'
        setErrorMsg(msg)
        toast.error(msg)
        return
      }
      window.dispatchEvent(new Event('bb-auth-change'))
      toast.success('Details saved! Welcome to Bloom Blossom.')
      onClose()
      if (onSuccess) onSuccess({ phoneVerified: true, isProfileComplete: true })
      router.refresh()
    } catch {
      const msg = 'We could not save your details right now. Please check your connection and try again.'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const expiryMins = Math.floor(expiryCountdown / 60)
  const expirySecs = String(expiryCountdown % 60).padStart(2, '0')
  const phoneValid = INDIAN_MOBILE_RE.test(phone)
  const googleHref = apiUrl(
    `/api/auth/google/start?returnTo=${encodeURIComponent(pathname || '/account')}`,
  )

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-[115] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="relative max-h-[92vh] w-full max-w-sm overflow-y-auto border border-border bg-white p-6 shadow-soft-lg">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close login modal"
          className="absolute right-4 top-4 rounded-full p-1 text-muted-foreground hover:bg-blush-soft hover:text-foreground"
        >
          <X className="h-5 w-5" strokeWidth={1.5} />
        </button>

        <h2 id="auth-modal-title" className="mb-1.5 text-xl font-bold text-foreground">
          {step === 'phone'
            ? mode === 'change-phone'
              ? 'Change Mobile Number'
              : mode === 'verify-phone'
                ? 'Verify Mobile Number'
                : pendingGoogleEmail
                  ? 'Verify Mobile to Link Google'
                  : authMethod === 'email' && emailAction === 'signup'
                    ? 'Create Account with Email'
                    : authMethod === 'email' && emailAction === 'forgot'
                      ? 'Reset Password'
                      : 'Login or Sign Up'
            : step === 'otp'
              ? 'Enter 6-Digit Mobile OTP'
              : step === 'email-otp'
                ? emailOtpPurpose === 'reset'
                  ? 'Reset Password via Email OTP'
                  : 'Verify Your Email'
                : 'Complete Your Details'}
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">
          {step === 'phone'
            ? mode === 'change-phone'
              ? 'Verify your new 10-digit Indian mobile number (+91) via OTP.'
              : mode === 'verify-phone'
                ? 'Verify your +91 mobile number once via OTP to place orders. You won\u2019t need OTP again unless you change your number.'
                : pendingGoogleEmail
                  ? `Google verified (${pendingGoogleEmail}). Confirm your +91 mobile number once to complete sign-in.`
                  : authMethod === 'email' && emailAction === 'signup'
                    ? 'Enter your name, email & password. We will verify your email once with a 6-digit OTP.'
                    : authMethod === 'email' && emailAction === 'forgot'
                      ? 'Enter your registered email to receive a 6-digit password reset code.'
                      : 'Sign in quickly with Google, Mobile OTP, or Email & Password.'
            : step === 'otp'
              ? `We sent a 6-digit SMS code to +91 ${phone}`
              : step === 'email-otp'
                ? `We sent a 6-digit verification code to ${authEmail}`
                : 'First name is required. Delivery address can be added now or later at checkout.'}
        </p>

        {pendingGoogleEmail && step !== 'profile' && (
          <div className="mb-4 flex items-center justify-between gap-2 border border-border bg-blush-soft px-3 py-2 text-xs text-plum">
            <span>Linking Google: {pendingGoogleEmail}</span>
            <button
              type="button"
              onClick={() => void handleCancelGoogleLink()}
              className="font-semibold underline hover:text-foreground"
            >
              Cancel
            </button>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {errorMsg}
          </div>
        )}

        {step === 'phone' ? (
          <div className="flex flex-col gap-4">
            {googleOAuthEnabled && mode === 'login' && !pendingGoogleEmail && (
              <>
                <a
                  href={googleHref}
                  className="flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-border bg-white text-sm font-medium text-foreground transition-colors hover:border-foreground hover:bg-blush/30"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.05 21.22 7.21 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.02 14.03A7.2 7.2 0 0 1 4.64 12c0-.7.13-1.39.38-2.03V6.83H1.01A11.98 11.98 0 0 0 0 12c0 1.93.46 3.76 1.01 5.17l4.01-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.78c1.79 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.78 1.01 6.83l4.01 3.14C6 6.97 8.75 4.78 12 4.78z"
                    />
                  </svg>
                  Continue with Google
                </a>
                <div className="relative flex items-center justify-center text-[11px] uppercase tracking-wider text-muted-foreground">
                  <span className="w-full border-t border-border" />
                  <span className="bg-white px-2.5">or continue with</span>
                  <span className="w-full border-t border-border" />
                </div>
              </>
            )}

            {emailAuthEnabled && mode === 'login' && !pendingGoogleEmail && (
              <div className="grid grid-cols-2 gap-1.5 rounded-full border border-border bg-blush-soft/40 p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('')
                    setAuthMethod('phone')
                  }}
                  className={`flex h-8 items-center justify-center gap-1.5 rounded-full transition-colors ${
                    authMethod === 'phone'
                      ? 'bg-foreground text-white shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Mobile OTP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('')
                    setAuthMethod('email')
                  }}
                  className={`flex h-8 items-center justify-center gap-1.5 rounded-full transition-colors ${
                    authMethod === 'email'
                      ? 'bg-foreground text-white shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email &amp; Password
                </button>
              </div>
            )}

            {authMethod === 'email' && mode === 'login' && !pendingGoogleEmail ? (
              <form onSubmit={handleEmailAuthSubmit} className="flex flex-col gap-3.5">
                {emailAction !== 'forgot' && (
                  <div className="flex items-center justify-between border-b border-border pb-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg('')
                        setEmailAction('login')
                      }}
                      className={`font-semibold ${
                        emailAction === 'login'
                          ? 'text-foreground underline underline-offset-4'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg('')
                        setEmailAction('signup')
                      }}
                      className={`font-semibold ${
                        emailAction === 'signup'
                          ? 'text-foreground underline underline-offset-4'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                )}

                {emailAction === 'signup' && (
                  <div>
                    <label
                      htmlFor="auth-email-name"
                      className="mb-1 block text-xs font-semibold uppercase tracking-wide text-foreground"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-email-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={authName}
                      onChange={(e) => {
                        setErrorMsg('')
                        setAuthName(e.target.value)
                      }}
                      placeholder="Meera Kapoor"
                      className="h-11 w-full border border-input bg-white px-3 text-sm outline-none focus:border-foreground"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email-input"
                    className="mb-1 block text-xs font-semibold uppercase tracking-wide text-foreground"
                  >
                    Email Address
                  </label>
                  <input
                    id="auth-email-input"
                    type="email"
                    autoComplete="email"
                    required
                    value={authEmail}
                    onChange={(e) => {
                      setErrorMsg('')
                      setAuthEmail(e.target.value)
                    }}
                    placeholder="you@example.com"
                    className="h-11 w-full border border-input bg-white px-3 text-sm outline-none focus:border-foreground"
                  />
                </div>

                {emailAction !== 'forgot' && (
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label
                        htmlFor="auth-email-password"
                        className="block text-xs font-semibold uppercase tracking-wide text-foreground"
                      >
                        Password
                      </label>
                      {emailAction === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMsg('')
                            setEmailAction('forgot')
                            setTurnstileReset((c) => c + 1)
                          }}
                          className="text-[11px] font-medium text-plum hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-email-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={
                          emailAction === 'signup' ? 'new-password' : 'current-password'
                        }
                        required
                        minLength={emailAction === 'signup' ? 8 : 1}
                        maxLength={128}
                        value={authPassword}
                        onChange={(e) => {
                          setErrorMsg('')
                          setAuthPassword(e.target.value)
                        }}
                        placeholder={
                          emailAction === 'signup'
                            ? 'Min 8 chars with letters & numbers'
                            : 'Enter password'
                        }
                        className="h-11 w-full border border-input bg-white pl-3 pr-10 text-sm outline-none focus:border-foreground"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <TurnstileWidget onToken={setTurnstileToken} resetCounter={turnstileReset} />

                {emailAction === 'signup' && (
                  <Checkbox
                    id="auth-email-policy-consent"
                    checked={agreedPolicy}
                    onCheckedChange={(v) => setAgreedPolicy(Boolean(v))}
                  >
                    I accept the{' '}
                    <Link href="/policies/terms-and-conditions" className="font-medium text-plum underline">
                      Terms
                    </Link>{' '}
                    &amp;{' '}
                    <Link href="/policies/privacy-policy" className="font-medium text-plum underline">
                      Privacy Policy
                    </Link>
                    .
                  </Checkbox>
                )}

                <button
                  type="submit"
                  disabled={
                    loading ||
                    !authEmail.trim() ||
                    (emailAction === 'signup' &&
                      (authName.trim().length < 2 ||
                        authPassword.length < 8 ||
                        !hasLetterAndNumber(authPassword) ||
                        !agreedPolicy)) ||
                    (emailAction === 'login' && !authPassword) ||
                    Boolean(turnstileSiteKey && !turnstileToken)
                  }
                  className="mt-1 flex h-11 w-full items-center justify-center rounded-full bg-foreground text-sm font-medium text-white transition-colors hover:bg-black/85 disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : emailAction === 'signup' ? (
                    'Create Account & Verify Email'
                  ) : emailAction === 'forgot' ? (
                    'Send Reset Code'
                  ) : (
                    'Sign In'
                  )}
                </button>

                {emailAction === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('')
                      setEmailAction('login')
                      setTurnstileReset((c) => c + 1)
                    }}
                    className="inline-flex items-center justify-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Sign In
                  </button>
                )}
              </form>
            ) : (
            <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
              <div>
                <label
                  htmlFor="phone"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-foreground"
                >
                  Indian Mobile Number
                </label>
                <div className="flex border border-input bg-white focus-within:border-foreground">
                  <span className="flex items-center border-r border-border bg-blush-soft px-3 text-sm font-medium text-foreground">
                    +91
                  </span>
                  <input
                    id="phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    required
                    value={phone}
                    onChange={(e) => {
                      setErrorMsg('')
                      const digits = e.target.value.replace(/\D/g, '')
                      setPhone(digits.length > 10 ? digits.slice(-10) : digits)
                    }}
                    className="h-11 flex-1 border-0 bg-transparent px-3 text-sm outline-none"
                    placeholder="98765 43210"
                    maxLength={16}
                  />
                </div>
                {phone.length > 0 && !phoneValid && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Enter 10 digits starting with 6, 7, 8, or 9.
                  </p>
                )}
              </div>

              <TurnstileWidget onToken={setTurnstileToken} resetCounter={turnstileReset} />

              <Checkbox
                id="auth-policy-consent"
                checked={agreedPolicy}
                onCheckedChange={(v) => setAgreedPolicy(Boolean(v))}
              >
                I accept the{' '}
                <Link href="/policies/terms-and-conditions" className="font-medium text-plum underline">
                  Terms
                </Link>{' '}
                &amp;{' '}
                <Link href="/policies/privacy-policy" className="font-medium text-plum underline">
                  Privacy Policy
                </Link>
                .
              </Checkbox>

              <button
                type="submit"
                disabled={
                  loading ||
                  !phoneValid ||
                  !agreedPolicy ||
                  Boolean(turnstileSiteKey && !turnstileToken)
                }
                className="mt-1 flex h-11 w-full items-center justify-center rounded-full bg-foreground text-sm font-medium text-white transition-colors hover:bg-black/85 disabled:opacity-50"
              >
                {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Send OTP'}
              </button>
            </form>
            )}
          </div>
        ) : step === 'otp' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submitVerifyCode(otp)
            }}
            className="flex flex-col gap-4"
          >
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="otp"
                  className="block text-xs font-semibold uppercase tracking-wide text-foreground"
                >
                  One Time Password
                </label>
                <span
                  className={`text-[11px] font-medium tabular-nums ${
                    expiryCountdown <= 0 ? 'text-red-600' : 'text-muted-foreground'
                  }`}
                >
                  {expiryCountdown <= 0 ? 'Expired' : `Expires in ${expiryMins}:${expirySecs}`}
                </span>
              </div>
              <input
                ref={otpInputRef}
                id="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                value={otp}
                onChange={(e) => {
                  setErrorMsg('')
                  setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                }}
                className="h-12 w-full border border-input bg-white px-3 text-center text-lg font-semibold tracking-[0.35em] outline-none focus:border-foreground"
                placeholder="••••••"
                maxLength={6}
              />
            </div>

            {expiryCountdown <= 0 && (
              <p className="border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                This OTP has expired. Please tap Resend OTP below to get a fresh code.
              </p>
            )}

            <button
              type="submit"
              disabled={loading || otp.length !== 6 || expiryCountdown <= 0}
              className="flex h-11 w-full items-center justify-center rounded-full bg-foreground text-sm font-medium text-white transition-colors hover:bg-black/85 disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Verify & Login'}
            </button>

            {turnstileSiteKey && cooldown <= 0 && (
              <TurnstileWidget onToken={setTurnstileToken} resetCounter={turnstileReset} />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setOtp('')
                  setErrorMsg('')
                  setTurnstileToken('')
                  setTurnstileReset((c) => c + 1)
                  setStep('phone')
                }}
                className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Change number
              </button>

              <div className="flex items-center gap-3">
                {voiceFallbackEnabled && (
                  <button
                    type="button"
                    disabled={cooldown > 0 || loading || Boolean(turnstileSiteKey && !turnstileToken)}
                    onClick={() => void handleResendOtp('voice')}
                    className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
                  >
                    <PhoneCall className="h-3 w-3" />
                    Voice Call
                  </button>
                )}
                <button
                  type="button"
                  disabled={cooldown > 0 || loading || Boolean(turnstileSiteKey && !turnstileToken)}
                  onClick={() => void handleResendOtp('sms')}
                  className="font-semibold text-plum hover:underline disabled:text-muted-foreground disabled:no-underline"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                </button>
              </div>
            </div>
          </form>
        ) : step === 'email-otp' ? (
          <form onSubmit={handleEmailResetSubmit} className="flex flex-col gap-4">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="email-otp"
                  className="block text-xs font-semibold uppercase tracking-wide text-foreground"
                >
                  6-Digit Email Code
                </label>
                <span
                  className={`text-[11px] font-medium tabular-nums ${
                    expiryCountdown <= 0 ? 'text-red-600' : 'text-muted-foreground'
                  }`}
                >
                  {expiryCountdown <= 0 ? 'Expired' : `Expires in ${expiryMins}:${expirySecs}`}
                </span>
              </div>
              <input
                ref={emailOtpInputRef}
                id="email-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                value={emailOtp}
                onChange={(e) => {
                  setErrorMsg('')
                  setEmailOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                }}
                className="h-12 w-full border border-input bg-white px-3 text-center text-lg font-semibold tracking-[0.35em] outline-none focus:border-foreground"
                placeholder="••••••"
                maxLength={6}
              />
            </div>

            {emailOtpPurpose === 'reset' && (
              <div>
                <label
                  htmlFor="reset-new-password"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-foreground"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="reset-new-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => {
                      setErrorMsg('')
                      setNewPassword(e.target.value)
                    }}
                    placeholder="Min 8 chars with letters & numbers"
                    className="h-11 w-full border border-input bg-white pl-3 pr-10 text-sm outline-none focus:border-foreground"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {newPassword.length > 0 && (newPassword.length < 8 || !hasLetterAndNumber(newPassword)) && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Use at least 8 characters with both letters and numbers.
                  </p>
                )}
              </div>
            )}

            {expiryCountdown <= 0 && (
              <p className="border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                This code has expired. Tap Resend Code below to receive a fresh one.
              </p>
            )}

            <button
              type="submit"
              disabled={
                loading ||
                emailOtp.length !== 6 ||
                expiryCountdown <= 0 ||
                (emailOtpPurpose === 'reset' &&
                  (newPassword.length < 8 || !hasLetterAndNumber(newPassword)))
              }
              className="flex h-11 w-full items-center justify-center rounded-full bg-foreground text-sm font-medium text-white transition-colors hover:bg-black/85 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : emailOtpPurpose === 'reset' ? (
                'Reset Password & Sign In'
              ) : (
                'Verify Email & Create Account'
              )}
            </button>

            {turnstileSiteKey && cooldown <= 0 && (
              <TurnstileWidget onToken={setTurnstileToken} resetCounter={turnstileReset} />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setEmailOtp('')
                  setErrorMsg('')
                  setTurnstileToken('')
                  setTurnstileReset((c) => c + 1)
                  setStep('phone')
                }}
                className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Change email
              </button>

              <button
                type="button"
                disabled={cooldown > 0 || loading || Boolean(turnstileSiteKey && !turnstileToken)}
                onClick={() => void handleResendEmailCode()}
                className="font-semibold text-plum hover:underline disabled:text-muted-foreground disabled:no-underline"
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend Code'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCompleteProfile} className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="onb-first"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-foreground"
                >
                  First Name *
                </label>
                <input
                  id="onb-first"
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="First name"
                  className="h-10 w-full border border-input bg-white px-3 text-sm outline-none focus:border-foreground"
                />
              </div>
              <div>
                <label
                  htmlFor="onb-last"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-foreground"
                >
                  Last Name
                </label>
                <input
                  id="onb-last"
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Optional"
                  className="h-10 w-full border border-input bg-white px-3 text-sm outline-none focus:border-foreground"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="onb-email"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-foreground"
              >
                Email (Optional)
              </label>
              <input
                id="onb-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="For order receipts (optional)"
                className="h-10 w-full border border-input bg-white px-3 text-sm outline-none focus:border-foreground"
              />
            </div>

            <Checkbox
              id="onb-add-address"
              checked={addAddressNow}
              onCheckedChange={(v) => setAddAddressNow(Boolean(v))}
            >
              Add default delivery address now (optional — can skip until checkout)
            </Checkbox>

            {addAddressNow && (
              <div className="space-y-2.5 border border-border bg-blush-soft/50 p-3">
                <input
                  id="onb-address"
                  type="text"
                  aria-label="Delivery address"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="House / Flat no., Building, Street *"
                  className="h-10 w-full border border-input bg-white px-3 text-sm outline-none focus:border-foreground"
                />
                <input
                  type="text"
                  aria-label="Apartment, landmark or wing (optional)"
                  value={addressLine2}
                  onChange={(e) => setAddressLine2(e.target.value)}
                  placeholder="Landmark / Wing (optional)"
                  className="h-10 w-full border border-input bg-white px-3 text-sm outline-none focus:border-foreground"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    id="onb-city"
                    type="text"
                    aria-label="City"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City *"
                    className="h-10 w-full border border-input bg-white px-3 text-sm outline-none focus:border-foreground"
                  />
                  <input
                    id="onb-pincode"
                    type="text"
                    aria-label="Pincode"
                    inputMode="numeric"
                    required
                    maxLength={6}
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="400612 *"
                    className="h-10 w-full border border-input bg-white px-3 text-sm outline-none focus:border-foreground"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={
                loading ||
                !firstName.trim() ||
                (addAddressNow && (address.trim().length < 5 || !city.trim() || !/^\d{6}$/.test(pincode)))
              }
              className="mt-1 flex h-11 w-full items-center justify-center rounded-full bg-foreground text-sm font-medium text-white transition-colors hover:bg-black/85 disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Save Details & Continue'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
