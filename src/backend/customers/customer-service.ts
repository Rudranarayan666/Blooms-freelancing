import 'server-only'
import { DEFAULT_PRODUCT_IMAGE } from '@/shared/config/site'
import { isDbEnabled } from '@/backend/config/env'
import { connectToDatabase } from '@/backend/database/mongodb'
import { OrderModel, ProductModel, UserModel } from '@/backend/database/models'
import { AppError } from '@/backend/http/api-response'
import { toProduct } from '@/backend/catalog/catalog-service'
import { getOrderByNumberForCustomer, getOrdersByCustomer, getSavedAddresses } from '@/backend/orders/order-service'
import type { CustomerProfile, SavedAddress } from '@/shared/types/commerce'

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
  const doc = await UserModel.findOne({ uid }).select('-__v').lean()
  if (!doc) {
    return {
      uid,
      phone,
      name: '',
      addresses: [],
    }
  }
  const addresses = await getSavedAddresses(uid)
  return {
    uid: doc.uid,
    phone: doc.phone ?? phone,
    name: doc.name ?? '',
    email: doc.email ?? '',
    addresses,
    isBlocked: Boolean(doc.isBlocked),
    ...(doc.createdAt ? { createdAt: new Date(doc.createdAt).toISOString() } : {}),
  }
}

export async function updateCustomerProfile(
  uid: string,
  phone: string | null,
  input: { name: string; email?: string },
): Promise<CustomerProfile> {
  requireDb()
  await connectToDatabase()

  const updated = await UserModel.findOneAndUpdate(
    { uid },
    {
      $set: {
        name: input.name.trim(),
        email: input.email?.trim() ?? '',
      },
    },
  )
  if (!updated) {
    throw new AppError('Account not found.', 404, 'ACCOUNT_NOT_FOUND')
  }

  return getCustomerProfile(uid, phone)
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
    landmark: input.landmark?.trim() || '',
    city: input.city.trim(),
    state: input.state?.trim() || '',
    pincode: input.pincode.trim(),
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
  if (input.landmark !== undefined) target.landmark = input.landmark
  if (input.city !== undefined) target.city = input.city
  if (input.state !== undefined) target.state = input.state
  if (input.pincode !== undefined) target.pincode = input.pincode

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
    .select('-__v')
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
    ? { $or: [{ 'customer.uid': params.uid }, { 'customer.phone': params.phone }] }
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

  order.substitutionRecord = {
    requested: true,
    note: params.note || order.substitutionRecord?.note || '',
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
