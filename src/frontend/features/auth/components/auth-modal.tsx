'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Loader2, PhoneCall, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Checkbox } from '@/frontend/components/ui/checkbox'
import { TurnstileWidget, turnstileSiteKey } from '@/frontend/components/shared/turnstile-widget'
import { apiFetch, apiUrl } from '@/frontend/lib/api-client'
import { toast } from 'sonner'

const OTP_RESEND_COOLDOWN_SECONDS = 60
const OTP_EXPIRY_SECONDS = 300
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/

const googleOAuthEnabled =
  typeof process !== 'undefined' && process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === 'true'
const voiceFallbackEnabled =
  typeof process !== 'undefined' && process.env.NEXT_PUBLIC_MSG91_VOICE_FALLBACK_ENABLED === 'true'

export function AuthModal({
  isOpen,
  onClose,
  onSuccess,
  initialStep = 'phone',
  mode = 'login',
}: {
  isOpen: boolean
  onClose: () => void
  onSuccess?: () => void
  initialStep?: 'phone' | 'profile'
  mode?: 'login' | 'verify-phone' | 'change-phone'
}) {
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileReset, setTurnstileReset] = useState(0)
  const [agreedPolicy, setAgreedPolicy] = useState(false)

  const [pendingGoogleEmail, setPendingGoogleEmail] = useState<string | null>(null)

  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [addAddressNow, setAddAddressNow] = useState(false)
  const [address, setAddress] = useState('')
  const [addressLine2, setAddressLine2] = useState('')
  const [city, setCity] = useState('Thane')
  const [pincode, setPincode] = useState('')

  const [step, setStep] = useState<'phone' | 'otp' | 'profile'>(initialStep)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [expiryCountdown, setExpiryCountdown] = useState(OTP_EXPIRY_SECONDS)

  const otpInputRef = useRef<HTMLInputElement | null>(null)
  const lastAutoSubmittedOtpRef = useRef<string>('')
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    if (!isOpen || step === 'profile') return
    let active = true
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
    if (step !== 'otp' || expiryCountdown <= 0) return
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
          if (onSuccess) onSuccess()
          router.refresh()
        }
      } catch {
        setErrorMsg('Network error verifying OTP. Please retry.')
        toast.error('Network error verifying OTP. Please retry.')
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
      const msg = 'Please complete the human verification check first.'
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
        setTurnstileReset((c) => c + 1)
        return
      }

      setOtp('')
      lastAutoSubmittedOtpRef.current = ''
      setStep('otp')
      setCooldown(body?.cooldownSeconds ?? OTP_RESEND_COOLDOWN_SECONDS)
      setExpiryCountdown(body?.expiresInSeconds ?? OTP_EXPIRY_SECONDS)
      toast.success('6-digit OTP sent to your mobile number.')
    } catch {
      setErrorMsg('Network issue reaching SMS service. Please try again.')
      toast.error('Network issue reaching SMS service. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function handleResendOtp(channel: 'sms' | 'voice') {
    const cleanPhone = phone.replace(/\D/g, '').slice(-10)
    if (!INDIAN_MOBILE_RE.test(cleanPhone)) return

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
        setTurnstileReset((c) => c + 1)
        return
      }

      setOtp('')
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
      toast.success('Profile completed! Welcome to Bloom Blossom.')
      onClose()
      if (onSuccess) onSuccess()
      router.refresh()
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
                  : 'Login or Sign Up'
            : step === 'otp'
              ? 'Enter 6-Digit OTP'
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
                  : 'Enter your 10-digit Indian mobile number (+91) or continue with Google.'
            : step === 'otp'
              ? `We sent a 6-digit SMS code to +91 ${phone}`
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
                  <span className="bg-white px-2.5">or via mobile OTP</span>
                  <span className="w-full border-t border-border" />
                </div>
              </>
            )}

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
                      setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                    }}
                    className="h-11 flex-1 border-0 bg-transparent px-3 text-sm outline-none"
                    placeholder="98765 43210"
                    maxLength={10}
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setOtp('')
                  setErrorMsg('')
                  setStep('phone')
                  setTurnstileReset((c) => c + 1)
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
                    disabled={cooldown > 0 || loading}
                    onClick={() => void handleResendOtp('voice')}
                    className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
                  >
                    <PhoneCall className="h-3 w-3" />
                    Voice Call
                  </button>
                )}
                <button
                  type="button"
                  disabled={cooldown > 0 || loading}
                  onClick={() => void handleResendOtp('sms')}
                  className="font-semibold text-plum hover:underline disabled:text-muted-foreground disabled:no-underline"
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                </button>
              </div>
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
