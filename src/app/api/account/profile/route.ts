import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isDbEnabled } from '@/backend/config/env'
import { getCustomerSession } from '@/backend/auth/customer-auth'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { updateCustomerProfileAndAddresses } from '@/backend/orders/order-service'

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

export async function POST(req: Request) {
  try {
    if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const session = await getCustomerSession()
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!isDbEnabled()) {
      return NextResponse.json(
        { error: 'Profile database is not configured right now.' },
        { status: 503 },
      )
    }

    const ip = getClientIp(req.headers)
    const rl = await distributedRateLimit(`profile_${session.uid}_${ip}`, 20, 5 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Too many requests. Please wait a moment.' }, { status: 429 })
    }

    const bodyResult = await readBoundedJson(req, 32 * 1024)
    if (!bodyResult.ok) {
      return NextResponse.json({ error: bodyResult.error }, { status: bodyResult.status })
    }

    const parsed = legacyProfileAddressesSchema.safeParse(bodyResult.data)
    if (!parsed.success) {
      return NextResponse.json(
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

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[account/profile] error:', err)
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
  }
}
