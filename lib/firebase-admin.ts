import 'server-only'
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { isFirebaseAdminEnabled } from '@/lib/config'

function getAdminApp() {
  if (!isFirebaseAdminEnabled()) return null
  if (getApps().length) return getApp()
  return initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      // Support both literal newlines and escaped "\n" in the env var.
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    }),
  })
}

export type VerifiedUser = { uid: string; phone: string | null }

/**
 * Verifies a Firebase ID token from a phone-OTP sign-in. When Firebase Admin is
 * not configured (preview), it returns a demo user so the checkout/account flow
 * can still be exercised end to end.
 */
export async function verifyIdToken(idToken: string): Promise<VerifiedUser | null> {
  const app = getAdminApp()
  if (!app) {
    return { uid: 'demo-user', phone: '+910000000000' }
  }
  try {
    const decoded = await getAuth(app).verifyIdToken(idToken)
    return { uid: decoded.uid, phone: decoded.phone_number ?? null }
  } catch (error) {
    console.error('[v0] verifyIdToken failed:', error)
    return null
  }
}
