import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { customerAddressInputSchema } from '@/backend/validation/schemas'
import { addCustomerAddress } from '@/backend/customers/customer-service'
import { getSavedAddresses } from '@/backend/orders/order-service'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  try {
    const addresses = await getSavedAddresses(session.uid)
    return apiSuccess({ addresses })
  } catch (error) {
    console.error('[api/customer/addresses] GET error:', error)
    return apiError('Failed to load addresses', 500, 'ADDRESS_ERROR')
  }
}

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = customerAddressInputSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid address input',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const addresses = await addCustomerAddress(session.uid, session.phone, parsed.data)
    return apiSuccess({ addresses }, 201)
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/customer/addresses] POST error:', error)
    return apiError('Failed to save address', 500, 'ADDRESS_ERROR')
  }
}
