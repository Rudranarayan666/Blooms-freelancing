import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { OrderModel, ProductModel, UserModel } from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'
import { logAuthEvent } from '@/backend/auth/auth-audit'
import { toProduct } from '@/backend/catalog/catalog-service'
import { getOrderByNumberForCustomer, getOrdersByCustomer, getSavedAddresses } from '@/backend/orders/order-service'
import type { BrowsingHistoryEntry, CustomerProfile, SavedAddress } from '@/shared/types/commerce'

function requireDb() {
  if (!isDbEnabled()) {
    throw new AppError('Database is not connected.', 503, 'DB_DISABLED')
  }
}

export async function getCustomerProfile(
  uid: string,
  phone: string | null,
): Promise<CustomerProfile> {
  if (!isDbEnabled()) {
    return {
      uid,
      phone,
      name: '',
      addresses: [],
    }
  }
  await connectToDatabase()
  const doc = await UserModel.findOne({ uid }).select('-__v -passwordHash').lean()
  if (!doc) {
    return {
      uid,
      phone,
      name: '',
      addresses: [],
    }
  }
  const addresses = await getSavedAddresses(uid)
  const historyCutoff = Date.now() - 30 * 24 * 60 * 60 * 1000
  const browsingHistory: BrowsingHistoryEntry[] = Array.isArray(doc.browsingHistory)
    ? doc.browsingHistory
        .filter((h) => h.slug && (!h.viewedAt || new Date(h.viewedAt).getTime() >= historyCutoff))
        .slice(0, 16)
        .map((h) => ({
          slug: h.slug,
          ...(h.category ? { category: h.category } : {}),
          viewedAt: h.viewedAt ? new Date(h.viewedAt).toISOString() : new Date().toISOString(),
        }))
    : []
  const resolvedFirst = doc.firstName || (doc.name ? doc.name.split(/\s+/)[0] : '')
  return {
    uid: doc.uid,
    phone: doc.phone ?? phone,
    name: doc.name ?? '',
    ...(resolvedFirst ? { firstName: resolvedFirst } : {}),
    ...(doc.lastName ? { lastName: doc.lastName } : {}),
    email: doc.email || doc.authEmail || doc.googleEmail || '',
    addresses,
    browsingHistory,
    isProfileComplete: Boolean(doc.isProfileComplete || (resolvedFirst && addresses.length > 0)),
    status: (doc.status as 'active' | 'blocked' | 'deleted') || (doc.isBlocked ? 'blocked' : 'active'),
    isBlocked: Boolean(doc.isBlocked || doc.status === 'blocked'),
    ...(doc.lastLoginAt ? { lastLoginAt: new Date(doc.lastLoginAt).toISOString() } : {}),
    ...(doc.createdAt ? { createdAt: new Date(doc.createdAt).toISOString() } : {}),
  }
}

export async function completeCustomerProfile(
  uid: string,
  phone: string | null,
  input: {
    firstName: string
    lastName?: string
    email?: string
    address?: {
      label?: string
      address: string
      addressLine2?: string
      landmark?: string
      city: string
      state?: string
      pincode: string
      deliveryInstructions?: string
    }
  },
): Promise<CustomerProfile> {
  requireDb()
  await connectToDatabase()

  const first = input.firstName.trim()
  const last = (input.lastName || '').trim()
  const fullName = [first, last].filter(Boolean).join(' ').trim()
  const existing = await UserModel.findOne({ uid }).select('addresses isBlocked status')
  if (!existing || existing.isBlocked || existing.status === 'blocked' || existing.status === 'deleted') {
    throw new AppError('Account not found or restricted.', 404, 'ACCOUNT_NOT_FOUND')
  }

  let nextAddresses: Array<Record<string, unknown>> | null = null
  if (input.address) {
    const nextAddress = {
      label: (input.address.label || 'Home').trim().slice(0, 40),
      recipientName: fullName.slice(0, 100),
      recipientPhone: (phone || '').trim().slice(0, 20),
      address: input.address.address.trim().slice(0, 400),
      addressLine2: (input.address.addressLine2 || '').trim().slice(0, 200),
      landmark: (input.address.landmark || '').trim().slice(0, 160),
      city: input.address.city.trim().slice(0, 80),
      state: (input.address.state || '').trim().slice(0, 80),
      pincode: input.address.pincode.trim(),
      deliveryInstructions: (input.address.deliveryInstructions || '').trim().slice(0, 300),
      isDefault: true,
    }

    nextAddresses = [
      nextAddress,
      ...(existing.addresses ?? []).slice(0, 4).map((a) => ({
        label: a.label || 'Delivery Address',
        recipientName: a.recipientName || fullName,
        recipientPhone: a.recipientPhone || phone || '',
        address: a.address,
        addressLine2: a.addressLine2 || '',
        landmark: a.landmark || '',
        city: a.city,
        state: a.state || '',
        pincode: a.pincode,
        deliveryInstructions: a.deliveryInstructions || '',
        isDefault: false,
      })),
    ]
  }

  await UserModel.updateOne(
    { uid },
    {
      $set: {
        firstName: first,
        lastName: last,
        name: fullName,
        ...(input.email !== undefined ? { email: input.email.trim() } : {}),
        ...(nextAddresses ? { addresses: nextAddresses } : {}),
        isProfileComplete: Boolean(first),
      },
    },
  )

  await logAuthEvent({
    event: 'profile_completed',
    uid,
  })

  return getCustomerProfile(uid, phone)
}

export async function updateCustomerProfile(
  uid: string,
  phone: string | null,
  input: { firstName?: string; lastName?: string; name?: string; email?: string },
): Promise<CustomerProfile> {
  requireDb()
  await connectToDatabase()

  const first = input.firstName?.trim() || ''
  const last = input.lastName?.trim() || ''
  const fullName =
    input.name?.trim() || [first, last].filter(Boolean).join(' ').trim()

  const updated = await UserModel.findOneAndUpdate(
    { uid },
    {
      $set: {
        name: fullName,
        ...(first ? { firstName: first } : {}),
        ...(input.lastName !== undefined ? { lastName: last } : {}),
        ...(input.email !== undefined ? { email: input.email.trim() } : {}),
      },
    },
  )
  if (!updated) {
    throw new AppError('Account not found.', 404, 'ACCOUNT_NOT_FOUND')
  }

  return getCustomerProfile(uid, phone)
}

export async function recordCustomerBrowsingView(
  uid: string,
  slug: string,
  category?: string,
): Promise<BrowsingHistoryEntry[]> {
  if (!isDbEnabled()) return []
  await connectToDatabase()
  const user = await UserModel.findOne({ uid }).select('browsingHistory')
  if (!user) return []
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000
  const existing = (user.browsingHistory ?? []).filter(
    (h) => h.slug !== slug && (!h.viewedAt || new Date(h.viewedAt).getTime() >= cutoff),
  )
  const next = [
    { slug, category: category?.trim() || '', viewedAt: new Date() },
    ...existing,
  ].slice(0, 16)
  user.set('browsingHistory', next)
  await user.save()
  return next.map((h) => ({
    slug: h.slug,
    ...(h.category ? { category: h.category } : {}),
    viewedAt: new Date(h.viewedAt).toISOString(),
  }))
}

export async function addCustomerAddress(
  uid: string,
  phone: string | null,
  input: SavedAddress,
): Promise<SavedAddress[]> {
  requireDb()
  await connectToDatabase()

  const user = await UserModel.findOne({ uid })
  if (!user) {
    throw new AppError('Account not found.', 404, 'ACCOUNT_NOT_FOUND')
  }

  const nextAddr = {
    label: input.label || 'Delivery Address',
    recipientName: input.recipientName?.trim() || user.name || '',
    recipientPhone: input.recipientPhone?.trim() || phone || '',
    address: input.address.trim(),
    addressLine2: input.addressLine2?.trim() || '',
    landmark: input.landmark?.trim() || '',
    city: input.city.trim(),
    state: input.state?.trim() || '',
    pincode: input.pincode.trim(),
    deliveryInstructions: input.deliveryInstructions?.trim() || '',
    isDefault: Boolean(input.isDefault) || user.addresses.length === 0,
  }

  if (nextAddr.isDefault) {
    for (const existing of user.addresses) {
      existing.isDefault = false
    }
  }

  user.addresses.unshift(nextAddr)
  if (user.addresses.length > 5) {
    user.set('addresses', user.addresses.slice(0, 5))
  }
  await user.save()

  return getSavedAddresses(uid)
}

export async function updateCustomerAddress(
  uid: string,
  addressId: string,
  input: Partial<SavedAddress>,
): Promise<SavedAddress[]> {
  requireDb()
  await connectToDatabase()

  const user = await UserModel.findOne({ uid })
  if (!user) {
    throw new AppError('Customer profile not found', 404, 'USER_NOT_FOUND')
  }

  const target = user.addresses.find((a) => String(a._id) === addressId)
  if (!target) {
    throw new AppError('Saved address not found', 404, 'ADDRESS_NOT_FOUND')
  }

  if (input.isDefault) {
    for (const a of user.addresses) a.isDefault = false
    target.isDefault = true
  }
  if (input.label !== undefined) target.label = input.label
  if (input.recipientName !== undefined) target.recipientName = input.recipientName
  if (input.recipientPhone !== undefined) target.recipientPhone = input.recipientPhone
  if (input.address !== undefined) target.address = input.address
  if (input.addressLine2 !== undefined) target.addressLine2 = input.addressLine2
  if (input.landmark !== undefined) target.landmark = input.landmark
  if (input.city !== undefined) target.city = input.city
  if (input.state !== undefined) target.state = input.state
  if (input.pincode !== undefined) target.pincode = input.pincode
  if (input.deliveryInstructions !== undefined) {
    target.deliveryInstructions = input.deliveryInstructions
  }

  await user.save()
  return getSavedAddresses(uid)
}

export async function deleteCustomerAddress(
  uid: string,
  addressId: string,
): Promise<SavedAddress[]> {
  requireDb()
  await connectToDatabase()

  const user = await UserModel.findOne({ uid })
  if (!user) {
    throw new AppError('Customer profile not found', 404, 'USER_NOT_FOUND')
  }

  const beforeLen = user.addresses.length
  const filtered = user.addresses.filter((a) => String(a._id) !== addressId)
  if (filtered.length === beforeLen) {
    throw new AppError('Saved address not found', 404, 'ADDRESS_NOT_FOUND')
  }

  if (filtered.length > 0 && !filtered.some((a) => a.isDefault)) {
    filtered[0].isDefault = true
  }

  user.set('addresses', filtered)
  await user.save()
  return getSavedAddresses(uid)
}

export async function buildReorderCartPayload(
  orderNumber: string,
  uid: string,
  phone: string | null,
) {
  const order = await getOrderByNumberForCustomer(orderNumber, uid, phone)
  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND')
  }

  const slugs = Array.from(new Set(order.items.map((i) => i.slug)))
  await connectToDatabase()
  const rawProducts = await ProductModel.find({
    slug: { $in: slugs },
    active: { $ne: false },
  })
    .select('-__v -costPrice')
    .lean()
  const bySlug = new Map(rawProducts.map((d) => [d.slug, toProduct(d)]))

  const availableItems = []
  const unavailableItems = []

  for (const item of order.items) {
    const live = bySlug.get(item.slug)
    if (!live || live.inStock === false) {
      unavailableItems.push({ slug: item.slug, name: item.name, reason: 'Out of stock or unavailable' })
      continue
    }
    const maxQty =
      live.trackInventory || (live.stockQuantity ?? 0) > 0
        ? Math.min(item.quantity, live.stockQuantity ?? 0)
        : item.quantity
    if (maxQty <= 0) {
      unavailableItems.push({ slug: item.slug, name: item.name, reason: 'Out of stock' })
      continue
    }
    availableItems.push({
      slug: live.slug,
      name: live.name,
      qty: maxQty,
      price: live.price,
      image: live.images[0] || item.image || DEFAULT_PRODUCT_IMAGE,
      ...(item.itemType === 'custom-hamper' ? { itemType: item.itemType } : {}),
      ...(item.hamperDetails
        ? {
            hamperDetails: item.hamperDetails,
          }
        : {}),
      ...(item.personalisation ? { personalisation: item.personalisation } : {}),
      ...(item.substitutionPreference
        ? { substitutionPreference: item.substitutionPreference }
        : {}),
    })
  }

  return { availableItems, unavailableItems }
}

export async function updateCustomerSubstitutionResponse(params: {
  orderNumber: string
  uid: string
  phone: string | null
  approved: boolean
  note?: string
}) {
  requireDb()
  await connectToDatabase()

  const ownerFilter = params.phone
    ? {
        $or: [
          { 'customer.uid': params.uid },
          { 'customer.phone': params.phone, 'customer.uid': { $in: [null, ''] } },
          { 'customer.phone': params.phone, 'customer.uid': { $exists: false } },
        ],
      }
    : { 'customer.uid': params.uid }

  const order = await OrderModel.findOne({ orderNumber: params.orderNumber, ...ownerFilter })
  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND')
  }
  if (['ready-for-dispatch', 'out-for-delivery', 'delivered', 'cancelled', 'refunded'].includes(order.status ?? 'pending')) {
    throw new AppError(
      `Substitution preferences cannot be updated after order is ${order.status}.`,
      409,
      'INVALID_ORDER_STATE',
    )
  }

  if (!order.substitutionRecord?.requested) {
    throw new AppError(
      'No active substitution request exists for this order.',
      409,
      'NO_SUBSTITUTION_REQUEST',
    )
  }

  order.substitutionRecord = {
    requested: true,
    note: order.substitutionRecord?.note || '',
    customerNote: (params.note || '').trim().slice(0, 300),
    customerApproved: params.approved,
    updatedAt: new Date(),
  }
  order.statusHistory.push({
    status: order.status,
    note: `Customer ${params.approved ? 'approved' : 'declined'} stem/wrap substitution`,
    updatedBy: `customer:${params.uid}`,
    updatedAt: new Date(),
  })
  await order.save()
  return order.substitutionRecord
}

export async function getCustomerOrdersSummary(uid: string, phone: string | null) {
  return getOrdersByCustomer(uid, phone)
}
