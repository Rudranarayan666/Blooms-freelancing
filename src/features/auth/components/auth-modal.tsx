'use client'

import { useState, useEffect } from 'react'
import { RecaptchaVerifier, signInWithPhoneNumber, type ConfirmationResult } from 'firebase/auth'
import { X, Loader2 } from 'lucide-react'
import { getFirebaseAuth } from '@/features/auth/firebase-client'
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="relative w-full max-w-sm rounded-2xl border border-border bg-background p-6 shadow-xl">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-5 w-5" strokeWidth={1.5} />
        </button>

        <h2 className="mb-2 font-serif text-2xl font-semibold text-foreground">
          {step === 'phone' ? 'Login or Sign Up' : 'Enter OTP'}
        </h2>
        <p className="mb-6 text-sm text-muted-foreground">
          {step === 'phone'
            ? 'Enter your mobile number to proceed.'
            : `We sent a code to ${phone}`}
        </p>

        {step === 'phone' ? (
          <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
            <div>
              <label htmlFor="phone" className="mb-1 block text-sm font-medium text-foreground">
                Phone Number
              </label>
              <div className="flex rounded-lg border border-input shadow-sm focus-within:border-brand focus-within:ring-1 focus-within:ring-brand">
                <span className="flex items-center px-3 text-muted-foreground">+91</span>
                <input
                  id="phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                  className="flex-1 rounded-r-lg border-0 bg-transparent py-2.5 pr-3 outline-none"
                  placeholder="Enter 10-digit number"
                  maxLength={10}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading || phone.length !== 10}
              className="mt-2 flex w-full items-center justify-center rounded-lg bg-brand py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : 'Continue'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
            <div>
              <label htmlFor="otp" className="mb-1 block text-sm font-medium text-foreground">
                One Time Password (OTP)
              </label>
              <input
                id="otp"
                type="text"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                className="w-full rounded-lg border border-input bg-transparent px-3 py-2.5 outline-none focus:border-brand focus:ring-1 focus:ring-brand"
                placeholder="Enter 6-digit OTP"
                maxLength={6}
              />
            </div>
            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="mt-2 flex w-full items-center justify-center rounded-lg bg-brand py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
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
