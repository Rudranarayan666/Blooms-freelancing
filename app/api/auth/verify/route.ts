import { NextResponse } from 'next/server'
import { verifyIdToken } from '@/lib/firebase-admin'
import { createCustomerSession } from '@/lib/customer-auth'

export async function POST(req: Request) {
  try {
    const { idToken } = await req.json()
    if (!idToken) return NextResponse.json({ error: 'Missing token' }, { status: 400 })

    const user = await verifyIdToken(idToken)
    if (!user) return NextResponse.json({ error: 'Invalid token' }, { status: 401 })

    await createCustomerSession({ uid: user.uid, phone: user.phone })
    
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: 'Server error' }, { status: 500 })
  }
}
