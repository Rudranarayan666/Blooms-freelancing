'use client'

import { useState, useEffect } from 'react'
import { RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult } from 'firebase/auth'
import { ArrowLeft, X, Loader2 } from 'lucide-react'
import Link from 'next/link'
import { Checkbox } from '@/frontend/components/ui/checkbox'
import { getFirebaseAuth } from '@/frontend/features/auth/firebase-client'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'

declare global {
  interface Window {
    recaptchaVerifier: RecaptchaVerifier | undefined
  }
}

export function AuthModal({
  isOpen,
  onClose,
  onSuccess,
}: {
  isOpen: boolean
  onClose: () => void
  onSuccess?: () => void
}) {
  const [phone, setPhone] = useState('')
  const [otp, setOtp] = useState('')
  const [agreedPolicy, setAgreedPolicy] = useState(false)
  const [step, setStep] = useState<'phone' | 'otp'>('phone')
  const [loading, setLoading] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null)
  const router = useRouter()

  const firebaseAvailable = typeof window !== 'undefined' && Boolean(getFirebaseAuth())

  useEffect(() => {
    if (isOpen && typeof window !== 'undefined' && getFirebaseAuth()) {
      if (window.recaptchaVerifier) {
        window.recaptchaVerifier.clear()
        window.recaptchaVerifier = undefined
      }
      window.recaptchaVerifier = new RecaptchaVerifier(getFirebaseAuth()!, 'recaptcha-container', {
        size: 'invisible',
      })
    }

    return () => {
      if (window.recaptchaVerifier) {
        window.recaptchaVerifier.clear()
        window.recaptchaVerifier = undefined
      }
    }
  }, [isOpen])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldown])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  async function requestOtpCode() {
    const auth = getFirebaseAuth()
    if (!auth) {
      toast.error('Phone OTP service is currently unavailable. Try ordering via WhatsApp.')
      return
    }

    const cleanPhone = phone.replace(/\D/g, '').slice(-10)
    if (cleanPhone.length !== 10) {
      toast.error('Please enter a valid 10-digit Indian mobile number.')
      return
    }

    const formattedPhone = `+91${cleanPhone}`
    setLoading(true)
    try {
      if (!window.recaptchaVerifier) {
        window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
        })
      }
      const confirmation = await signInWithPhoneNumber(
        auth,
        formattedPhone,
        window.recaptchaVerifier,
      )
      setConfirmationResult(confirmation)
      setStep('otp')
      setCooldown(30)
      toast.success('OTP sent!')
    } catch (error) {
      console.error('Firebase Auth Error (Send OTP):', error)
      toast.error("Couldn't send OTP, please check your number and try again.")
      if (window.recaptchaVerifier) {
        window.recaptchaVerifier.clear()
        window.recaptchaVerifier = undefined
      }
      const recaptchaEl = document.getElementById('recaptcha-container')
      if (recaptchaEl) {
        recaptchaEl.replaceChildren()
        window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
        })
      }
    } finally {
      setLoading(false)
    }
  }

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    await requestOtpCode()
  }

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!confirmationResult) return

    setLoading(true)
    try {
      const result = await confirmationResult.confirm(otp)
      const idToken = await result.user.getIdToken()

      const res = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      })

      if (res.ok) {
        toast.success('Successfully logged in!')
        window.dispatchEvent(new Event('bb-auth-change'))
        onClose()
        if (onSuccess) onSuccess()
        router.refresh()
      } else {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null
        toast.error(errBody?.error || 'Failed to create session')
      }
    } catch (error) {
      console.error('Firebase Auth Error (Verify OTP):', error)
      toast.error('Incorrect OTP, please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-[115] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-sm border border-border bg-white p-6 shadow-soft-lg">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close login modal"
          className="absolute right-4 top-4 rounded-full p-1 text-muted-foreground hover:bg-blush-soft hover:text-foreground"
        >
          <X className="h-5 w-5" strokeWidth={1.5} />
        </button>

        <h2 id="auth-modal-title" className="mb-1.5 text-xl font-bold text-foreground">
          {step === 'phone' ? 'Login or Sign Up' : 'Enter OTP'}
        </h2>
        <p className="mb-5 text-sm text-muted-foreground">
          {step === 'phone'
            ? 'Enter your 10-digit Indian mobile number to verify.'
            : `We sent a 6-digit code to +91 ${phone}`}
        </p>

        {!firebaseAvailable && (
          <p className="mb-4 border border-border bg-blush-soft p-3 text-xs text-plum">
            Mobile OTP requires Firebase Authentication keys in environment configuration.
          </p>
        )}

        {step === 'phone' ? (
          <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
            <div>
              <label htmlFor="phone" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-foreground">
                Phone Number
              </label>
              <div className="flex border border-input bg-white focus-within:border-foreground">
                <span className="flex items-center px-3 text-sm text-muted-foreground">+91</span>
                <input
                  id="phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                  className="h-11 flex-1 border-0 bg-transparent pr-3 text-sm outline-none"
                  placeholder="Enter 10-digit number"
                  maxLength={10}
                />
              </div>
            </div>
            <Checkbox id="auth-policy-consent" checked={agreedPolicy} onCheckedChange={setAgreedPolicy}>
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
              disabled={loading || phone.length !== 10 || !firebaseAvailable || !agreedPolicy}
              className="mt-1 flex h-11 w-full items-center justify-center rounded-full bg-foreground text-sm font-medium text-white transition-colors hover:bg-black/85 disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Continue'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
            <div>
              <label htmlFor="otp" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-foreground">
                One Time Password (OTP)
              </label>
              <input
                id="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                className="h-11 w-full border border-input bg-white px-3 text-sm outline-none focus:border-foreground"
                placeholder="Enter 6-digit OTP"
                maxLength={6}
              />
            </div>
            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="mt-1 flex h-11 w-full items-center justify-center rounded-full bg-foreground text-sm font-medium text-white transition-colors hover:bg-black/85 disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Verify & Login'}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setOtp('')
                  setStep('phone')
                }}
                className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Change number
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={() => void requestOtpCode()}
                className="font-semibold text-plum hover:underline disabled:text-muted-foreground disabled:no-underline"
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
              </button>
            </div>
          </form>
        )}

        <div id="recaptcha-container"></div>
      </div>
    </div>
  )
}
