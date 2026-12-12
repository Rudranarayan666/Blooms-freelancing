import { getCustomerSession } from '@/backend/auth/customer-auth'
import { AppError, apiError, apiSuccess } from '@/backend/http/api-response'
import { distributedRateLimit, getClientIp } from '@/backend/security/rate-limit'
import { isAllowedOrigin, readBoundedJson } from '@/backend/security/request-guards'
import { customerAddressPatchSchema } from '@/backend/validation/schemas'
import { deleteCustomerAddress, updateCustomerAddress } from '@/backend/customers/customer-service'

export const dynamic = 'force-dynamic'

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`customer_addr_patch_${session.uid}_${ip}`, 25, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many address update requests.', 429, 'RATE_LIMITED')
  }

  const bodyResult = await readBoundedJson(req, 16 * 1024)
  if (!bodyResult.ok) {
    return apiError(bodyResult.error, bodyResult.status, 'INVALID_BODY')
  }

  const parsed = customerAddressPatchSchema.safeParse(bodyResult.data)
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message || 'Invalid address update',
      400,
      'VALIDATION_ERROR',
    )
  }

  try {
    const { id } = await context.params
    const addresses = await updateCustomerAddress(session.uid, id, parsed.data)
    return apiSuccess({ addresses })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/customer/addresses/[id]] PATCH error:', error)
    return apiError('Failed to update address', 500, 'ADDRESS_ERROR')
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAllowedOrigin(req, { requireExplicitOrigin: true })) {
    return apiError('Forbidden', 403, 'FORBIDDEN')
  }
  const session = await getCustomerSession()
  if (!session) {
    return apiError('Unauthorized', 401, 'UNAUTHORIZED')
  }
  const ip = getClientIp(req.headers)
  const rl = await distributedRateLimit(`customer_addr_delete_${session.uid}_${ip}`, 25, 5 * 60 * 1000)
  if (!rl.allowed) {
    return apiError('Too many address deletion requests.', 429, 'RATE_LIMITED')
  }

  try {
    const { id } = await context.params
    const addresses = await deleteCustomerAddress(session.uid, id)
    return apiSuccess({ addresses })
  } catch (error) {
    if (error instanceof AppError) {
      return apiError(error.message, error.status, error.code)
    }
    console.error('[api/customer/addresses/[id]] DELETE error:', error)
    return apiError('Failed to delete address', 500, 'ADDRESS_ERROR')
  }
}
