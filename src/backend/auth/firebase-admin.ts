import 'server-only'
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { isFirebaseAdminEnabled } from '@/backend/config/env'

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
 * Verifies a Firebase ID token from a phone-OTP sign-in. Fails closed unless
 * explicit local development bypass (`ALLOW_DEMO_AUTH=true` in non-production)
 * is enabled.
 */
export async function verifyIdToken(idToken: string): Promise<VerifiedUser | null> {
  const app = getAdminApp()
  if (!app) {
    if (process.env.NODE_ENV === 'development' && process.env.ALLOW_DEMO_AUTH === 'true') {
      return { uid: 'demo-user', phone: '+910000000000' }
    }
    console.error('[auth] Firebase Admin is not configured; rejecting token verification.')
    return null
  }
  try {
    const decoded = await getAuth(app).verifyIdToken(idToken, true)
    return { uid: decoded.uid, phone: decoded.phone_number ?? null }
  } catch (error) {
    console.error('[auth] verifyIdToken failed:', error)
    return null
  }
}
