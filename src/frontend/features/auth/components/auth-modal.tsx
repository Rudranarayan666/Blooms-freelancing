'use client'

import { useState, useEffect } from 'react'
import { RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult } from 'firebase/auth'
import { X, Loader2 } from 'lucide-react'
import { getFirebaseAuth } from '@/frontend/features/auth/firebase-client'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'

declare global {
  interface Window {
    recaptchaVerifier: any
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
  const [step, setStep] = useState<'phone' | 'otp'>('phone')
  const [loading, setLoading] = useState(false)
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null)
  const router = useRouter()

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

  if (!isOpen) return null

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    const auth = getFirebaseAuth()
    if (!auth) {
      toast.error('Firebase Auth not configured')
      return
    }
    
    // Ensure Indian number format
    const formattedPhone = phone.startsWith('+91') ? phone : `+91${phone}`
    
    setLoading(true)
    try {
      const appVerifier = window.recaptchaVerifier
      const confirmation = await signInWithPhoneNumber(auth, formattedPhone, appVerifier)
      setConfirmationResult(confirmation)
      setStep('otp')
      toast.success('OTP sent!')
    } catch (error: any) {
      console.error("Firebase Auth Error (Send OTP):", error)
      toast.error('Couldn\'t send OTP, please check your number and try again.')
      if (window.recaptchaVerifier) {
        window.recaptchaVerifier.clear()
        window.recaptchaVerifier = undefined
        window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
        })
      }
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!confirmationResult) return

    setLoading(true)
    try {
      const result = await confirmationResult.confirm(otp)
      const idToken = await result.user.getIdToken()
      
      // Send token to server to create cookie session
      const res = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken })
      })

      if (res.ok) {
        toast.success('Successfully logged in!')
        onClose()
        if (onSuccess) onSuccess()
        router.refresh()
      } else {
        toast.error('Failed to create session')
      }
    } catch (error: any) {
      console.error("Firebase Auth Error (Verify OTP):", error)
      toast.error('Incorrect OTP, please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[115] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-sm border border-border bg-white p-6 shadow-soft-lg">
        <button
          onClick={onClose}
          aria-label="Close login modal"
          className="absolute right-4 top-4 rounded-full p-1 text-muted-foreground hover:bg-blush-soft hover:text-foreground"
        >
          <X className="h-5 w-5" strokeWidth={1.5} />
        </button>

        <h2 className="mb-1.5 text-xl font-bold text-foreground">
          {step === 'phone' ? 'Login or Sign Up' : 'Enter OTP'}
        </h2>
        <p className="mb-5 text-sm text-muted-foreground">
          {step === 'phone'
            ? 'Enter your mobile number to verify.'
            : `We sent a code to +91 ${phone}`}
        </p>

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
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                  className="h-11 flex-1 border-0 bg-transparent pr-3 text-sm outline-none"
                  placeholder="Enter 10-digit number"
                  maxLength={10}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading || phone.length !== 10}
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
          </form>
        )}

        <div id="recaptcha-container"></div>
      </div>
    </div>
  )
}
