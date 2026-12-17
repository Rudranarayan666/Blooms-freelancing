import test from 'node:test'
import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import {
  handleCorsPreflight,
  resolveAllowedCorsOrigin,
} from '../src/backend/security/cors'
import { toAdminProduct, toProduct, type RawProductDoc } from '../src/backend/catalog/catalog-service'
import { encodeAdminToken, parseAdminToken } from '../src/backend/auth/admin-token'
import { authenticateAdminCredentials, isRoleAllowed } from '../src/backend/auth/admin-auth'
import { assertStoreAcceptsNewOrders } from '../src/backend/catalog/pricing-service'
import { AppError } from '../src/backend/http/api-response'
import { DEFAULT_SITE_SETTINGS } from '../src/shared/types/commerce'
import type { Product } from '../src/shared/types/catalog'
import {
  compareProductsBySort,
  filterAndSortGiftMatches,
  isProductNewArrival,
  isProductTrending,
  rankGiftMatches,
} from '../src/frontend/features/catalog/discovery-config'
import {
  normalizeIndianPhoneDigits,
  OTP_RESEND_COOLDOWN_SECONDS,
} from '../src/backend/auth/otp-provider'
import {
  calculateMixedCartPartialPayment,
  deriveLedgerStatus,
} from '../src/backend/payment/partial-payment'

const SAMPLE_RAW_DOC: RawProductDoc = {
  slug: 'test-royal-rose-box',
  sku: 'BB-TEST-01',
  name: 'Royal Rose Box',
  costPrice: 420,
  price: 1299,
  originalPrice: 1599,
  images: ['https://res.cloudinary.com/demo/image/upload/v1/rose.webp'],
  categories: ['anniversary', 'roses'],
  subcategories: ['luxury-box'],
  tags: ['featured'],
  description: 'Handcrafted rose box.',
  availability: 'in-stock',
  inStock: true,
  active: true,
  status: 'published',
  stockQuantity: 10,
  trackInventory: true,
  shippingType: 'pan-india',
  partialPaymentEnabled: true,
  minAdvancePercent: 50,
}

function makeProduct(overrides: Partial<Product>): Product {
  return {
    slug: 'item',
    name: 'Item',
    price: 999,
    images: ['/placeholder.webp'],
    categories: ['birthday'],
    description: 'Gift item',
    availability: 'in-stock',
    inStock: true,
    active: true,
    shippingType: 'pan-india',
    ...overrides,
  }
}

test('CORS allowlist accepts configured origin and rejects unknown or insecure origins in production', () => {
  const prevEnv = process.env.NODE_ENV
  const prevAllowed = process.env.ALLOWED_ORIGINS
  ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
  process.env.ALLOWED_ORIGINS = 'https://bloomblossom.pages.dev, https://www.bloomblossom.in'

  try {
    const allowedReq = new Request('https://api.bloomblossom.in/api/catalog', {
      method: 'OPTIONS',
      headers: {
        origin: 'https://bloomblossom.pages.dev',
        host: 'api.bloomblossom.in',
      },
    })
    assert.equal(resolveAllowedCorsOrigin(allowedReq), 'https://bloomblossom.pages.dev')
    const preflightOk = handleCorsPreflight(allowedReq)
    assert.equal(preflightOk.status, 204)
    assert.equal(
      preflightOk.headers.get('access-control-allow-origin'),
      'https://bloomblossom.pages.dev',
    )
    assert.equal(preflightOk.headers.get('access-control-allow-credentials'), 'true')
    assert.notEqual(preflightOk.headers.get('access-control-allow-origin'), '*')

    const evilReq = new Request('https://api.bloomblossom.in/api/catalog', {
      method: 'OPTIONS',
      headers: {
        origin: 'https://attacker.example',
        host: 'api.bloomblossom.in',
      },
    })
    assert.equal(resolveAllowedCorsOrigin(evilReq), null)
    const preflightDenied = handleCorsPreflight(evilReq)
    assert.equal(preflightDenied.status, 403)
    assert.equal(preflightDenied.headers.get('access-control-allow-origin'), null)

    const httpOriginReq = new Request('https://api.bloomblossom.in/api/catalog', {
      headers: {
        origin: 'http://bloomblossom.pages.dev',
        host: 'api.bloomblossom.in',
      },
    })
    assert.equal(resolveAllowedCorsOrigin(httpOriginReq), null)
  } finally {
    ;(process.env as Record<string, string | undefined>).NODE_ENV = prevEnv
    if (prevAllowed === undefined) delete process.env.ALLOWED_ORIGINS
    else process.env.ALLOWED_ORIGINS = prevAllowed
  }
})

test('Public catalog projection hides costPrice while admin gating respects RBAC', () => {
  const pub = toProduct(SAMPLE_RAW_DOC, 4)
  assert.equal('costPrice' in pub, false)
  assert.equal(pub.isFastSelling, true)
  assert.equal(pub.recentSalesCount, 4)

  const slow = toProduct(SAMPLE_RAW_DOC, 1)
  assert.equal(slow.isFastSelling, false)

  const staffView = toAdminProduct(SAMPLE_RAW_DOC, false)
  assert.equal('costPrice' in staffView, false)

  const ownerView = toAdminProduct(SAMPLE_RAW_DOC, true)
  assert.equal(ownerView.costPrice, 420)
})

test('Admin tokens preserve RBAC role and identity cleanly', () => {
  const staffToken = encodeAdminToken({ adminRole: 'staff', adminId: 'ops-packer' })
  const parsedStaff = parseAdminToken(staffToken)
  assert.ok(parsedStaff)
  assert.equal(parsedStaff.adminRole, 'staff')
  assert.equal(parsedStaff.adminId, 'ops-packer')

  const ownerToken = encodeAdminToken({ adminRole: 'owner', adminId: 'primary-owner' })
  const parsedOwner = parseAdminToken(ownerToken)
  assert.ok(parsedOwner)
  assert.equal(parsedOwner.adminRole, 'owner')

  assert.equal(isRoleAllowed('staff', ['owner', 'admin']), false)
  assert.equal(isRoleAllowed('admin', ['owner', 'admin']), true)
  assert.equal(isRoleAllowed('owner', ['owner']), true)
})

test('Store availability modes enforce backend order blocking when paused or in maintenance', () => {
  assert.doesNotThrow(() =>
    assertStoreAcceptsNewOrders({ ...DEFAULT_SITE_SETTINGS, storeMode: 'NORMAL' }),
  )

  assert.throws(
    () =>
      assertStoreAcceptsNewOrders({
        ...DEFAULT_SITE_SETTINGS,
        storeMode: 'PAUSE_NEW_ORDERS',
        storeModeReason: 'Peak wedding orders',
      }),
    (err: unknown) =>
      err instanceof AppError && err.status === 503 && err.code === 'STORE_ORDERS_PAUSED',
  )

  assert.throws(
    () =>
      assertStoreAcceptsNewOrders({
        ...DEFAULT_SITE_SETTINGS,
        storeMode: 'MAINTENANCE_MODE',
        maintenanceMessage: 'Refreshing inventory',
      }),
    (err: unknown) =>
      err instanceof AppError && err.status === 503 && err.code === 'STORE_MAINTENANCE',
  )
})

test('Gift finder enforces recipient relevance, price min/max, new/old age filters, and trending detection', () => {
  const now = Date.now()
  const tenDaysAgo = new Date(now - 10 * 24 * 60 * 60 * 1000).toISOString()
  const ninetyDaysAgo = new Date(now - 90 * 24 * 60 * 60 * 1000).toISOString()

  const mansSet = makeProduct({
    slug: 'mens-classic-box',
    name: "Men's Watch & Perfumed Rose Box",
    price: 1150,
    originalPrice: 1499,
    categories: ['for-mans', 'birthday', 'hamper'],
    isFastSelling: true,
    recentSalesCount: 5,
    createdAt: tenDaysAgo,
  })
  const jhumkaSet = makeProduct({
    slug: 'bridal-jhumka-bangles',
    name: 'Bridal Jhumka & Bangles Hamper',
    price: 899,
    categories: ['bangles-jhumka', 'girls', 'wedding-nikah'],
    createdAt: ninetyDaysAgo,
  })
  const unisexCake = makeProduct({
    slug: 'choco-celebration-cake',
    name: 'Chocolate Celebration Bento Cake',
    price: 750,
    categories: ['birthday', 'cake', 'chocolate'],
    createdAt: ninetyDaysAgo,
    tags: ['trending'],
  })

  const catalog = [jhumkaSet, unisexCake, mansSet]

  // Recipient "him" excludes girls/jhumka and ranks for-mans top
  const himMatches = rankGiftMatches(catalog, 'birthday', 'him', 'any')
  assert.ok(himMatches.some((p) => p.slug === 'mens-classic-box'))
  assert.equal(
    himMatches.some((p) => p.slug === 'bridal-jhumka-bangles'),
    false,
  )

  // Recipient "her" excludes for-mans
  const herMatches = rankGiftMatches(catalog, 'wedding', 'her', 'any')
  assert.ok(herMatches.some((p) => p.slug === 'bridal-jhumka-bangles'))
  assert.equal(
    herMatches.some((p) => p.slug === 'mens-classic-box'),
    false,
  )

  // Price min/max + New vs Old filters
  const newFiltered = filterAndSortGiftMatches(catalog, {
    occasion: 'birthday',
    recipient: 'anyone',
    budget: 'any',
    minPrice: 700,
    maxPrice: 1200,
    age: 'new',
    sort: 'newest',
  })
  assert.deepEqual(
    newFiltered.matches.map((m) => m.slug),
    ['mens-classic-box'],
  )

  const oldFiltered = filterAndSortGiftMatches(catalog, {
    occasion: 'birthday',
    recipient: 'anyone',
    budget: 'any',
    minPrice: 700,
    maxPrice: 1200,
    age: 'older',
    sort: 'oldest',
  })
  assert.equal(oldFiltered.matches.some((m) => m.slug === 'mens-classic-box'), false)
  assert.ok(oldFiltered.matches.some((m) => m.slug === 'choco-celebration-cake'))

  // Trending + New Arrival helpers
  assert.equal(isProductTrending(mansSet), true)
  assert.equal(isProductTrending(unisexCake), true)
  assert.equal(isProductTrending(jhumkaSet), false)

  assert.equal(isProductNewArrival(mansSet, now), true)
  assert.equal(isProductNewArrival(jhumkaSet, now), false)

  const sortedByOldest = [...catalog].sort((a, b) => compareProductsBySort(a, b, 'oldest'))
  assert.equal(sortedByOldest[sortedByOldest.length - 1]?.slug, 'mens-classic-box')
})

test('Customer OTP preflight uses 60s cooldown and normalizes Indian phone digits', () => {
  assert.equal(OTP_RESEND_COOLDOWN_SECONDS, 60)
  assert.equal(normalizeIndianPhoneDigits('+91 98765-43210'), '9876543210')
  assert.equal(normalizeIndianPhoneDigits('9876543210'), '9876543210')
  assert.equal(normalizeIndianPhoneDigits('1234567890'), null)
  assert.equal(normalizeIndianPhoneDigits('999'), null)
})

test('Partial-payment Change Request stays OFF by default and clamps mixed carts when enabled', () => {
  const pFull = makeProduct({
    slug: 'full-rose',
    price: 1000,
    partialPaymentEnabled: false,
  })
  const pPartial = makeProduct({
    slug: 'partial-hamper',
    price: 2000,
    partialPaymentEnabled: true,
    minAdvancePercent: 50,
  })
  const catalogMap = new Map([
    [pFull.slug, pFull],
    [pPartial.slug, pPartial],
  ])
  const items = [
    { slug: 'full-rose', name: 'Full Rose', price: 1000, quantity: 1, itemType: 'standard' as const },
    { slug: 'partial-hamper', name: 'Partial Hamper', price: 2000, quantity: 1, itemType: 'standard' as const },
  ]

  // Feature flag OFF (default): must enforce 100% upfront
  const disabledQuote = calculateMixedCartPartialPayment({
    items,
    subtotal: 3000,
    discountAmount: 0,
    shippingFee: 100,
    totalAmount: 3100,
    catalogBySlug: catalogMap,
    settings: { partialPaymentEnabled: false },
    requestedOnlineAmount: 1500,
  })
  assert.equal(disabledQuote.featureEnabled, false)
  assert.equal(disabledQuote.eligible, false)
  assert.equal(disabledQuote.selectedOnlinePayable, 3100)
  assert.equal(disabledQuote.remainingBalance, 0)

  // Feature flag ON with mixed cart + discount (₹300 total discount: ₹100 on full-rose, ₹200 on partial-hamper)
  // Net full-rose = 900; net partial-hamper = 1800 -> 50% min = 900; shipping = 100 -> minOnline = 900 + 900 + 100 = 1900; total = 2800
  const lowClampedQuote = calculateMixedCartPartialPayment({
    items,
    subtotal: 3000,
    discountAmount: 300,
    shippingFee: 100,
    totalAmount: 2800,
    catalogBySlug: catalogMap,
    settings: { partialPaymentEnabled: true },
    requestedOnlineAmount: 500,
  })
  assert.equal(lowClampedQuote.featureEnabled, true)
  assert.equal(lowClampedQuote.eligible, true)
  assert.equal(lowClampedQuote.minOnlinePayable, 1900)
  assert.equal(lowClampedQuote.selectedOnlinePayable, 1900)
  assert.equal(lowClampedQuote.remainingBalance, 900)

  const customHigherQuote = calculateMixedCartPartialPayment({
    items,
    subtotal: 3000,
    discountAmount: 300,
    shippingFee: 100,
    totalAmount: 2800,
    catalogBySlug: catalogMap,
    settings: { partialPaymentEnabled: true },
    requestedOnlineAmount: 2400,
  })
  assert.equal(customHigherQuote.selectedOnlinePayable, 2400)
  assert.equal(customHigherQuote.remainingBalance, 400)

  // Explicit full-payment choice: pay everything now, keep min advance for UI display
  const fullChoiceQuote = calculateMixedCartPartialPayment({
    items,
    subtotal: 3000,
    discountAmount: 300,
    shippingFee: 100,
    totalAmount: 2800,
    catalogBySlug: catalogMap,
    settings: { partialPaymentEnabled: true },
    paymentChoice: 'full',
  })
  assert.equal(fullChoiceQuote.eligible, false)
  assert.equal(fullChoiceQuote.minOnlinePayable, 1900)
  assert.equal(fullChoiceQuote.selectedOnlinePayable, 2800)
  assert.equal(fullChoiceQuote.remainingBalance, 0)

  // Explicit partial choice defaults to the minimum advance
  const partialChoiceQuote = calculateMixedCartPartialPayment({
    items,
    subtotal: 3000,
    discountAmount: 300,
    shippingFee: 100,
    totalAmount: 2800,
    catalogBySlug: catalogMap,
    settings: { partialPaymentEnabled: true },
    paymentChoice: 'partial',
  })
  assert.equal(partialChoiceQuote.eligible, true)
  assert.equal(partialChoiceQuote.selectedOnlinePayable, 1900)
  assert.equal(partialChoiceQuote.remainingBalance, 900)

  // Admin-configured balance-at-delivery fee applies only when partial payment is used
  const partialWithFeeQuote = calculateMixedCartPartialPayment({
    items,
    subtotal: 3000,
    discountAmount: 300,
    shippingFee: 100,
    totalAmount: 2800,
    catalogBySlug: catalogMap,
    settings: { partialPaymentEnabled: true, partialPaymentFee: 200 },
    requestedOnlineAmount: 1900,
    paymentChoice: 'partial',
  })
  assert.equal(partialWithFeeQuote.eligible, true)
  assert.equal(partialWithFeeQuote.partialPaymentFee, 200)
  assert.equal(partialWithFeeQuote.totalAmount, 3000)
  assert.equal(partialWithFeeQuote.maxOnlinePayable, 2800)
  assert.equal(partialWithFeeQuote.selectedOnlinePayable, 1900)
  assert.equal(partialWithFeeQuote.remainingBalance, 1100)

  const fullWithFeeQuote = calculateMixedCartPartialPayment({
    items,
    subtotal: 3000,
    discountAmount: 300,
    shippingFee: 100,
    totalAmount: 2800,
    catalogBySlug: catalogMap,
    settings: { partialPaymentEnabled: true, partialPaymentFee: 200 },
    paymentChoice: 'full',
  })
  assert.equal(fullWithFeeQuote.eligible, false)
  assert.equal(fullWithFeeQuote.partialPaymentFee, 200)
  assert.equal(fullWithFeeQuote.totalAmount, 2800)
  assert.equal(fullWithFeeQuote.remainingBalance, 0)

  // Ledger state derivation
  assert.equal(deriveLedgerStatus(2800, 0), 'UNPAID')
  assert.equal(deriveLedgerStatus(2800, 1900), 'PARTIALLY_PAID')
  assert.equal(deriveLedgerStatus(2800, 2800), 'PAID')
  assert.equal(deriveLedgerStatus(2800, 2900), 'PAID')
})

test('authenticateAdminCredentials supports blank, owner, admin, and configured ADMIN_USERNAME', async () => {
  const prevDb = process.env.MONGODB_URI
  const prevHash = process.env.ADMIN_PASSWORD_HASH
  const prevUser = process.env.ADMIN_USERNAME

  delete process.env.MONGODB_URI
  process.env.ADMIN_USERNAME = 'studio-boss'
  process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync('test-pass-check', 4)

  try {
    assert.equal((await authenticateAdminCredentials('', 'test-pass-check')).ok, true)
    assert.equal((await authenticateAdminCredentials('owner', 'test-pass-check')).ok, true)
    assert.equal((await authenticateAdminCredentials('admin', 'test-pass-check')).ok, true)
    assert.equal((await authenticateAdminCredentials('studio-boss', 'test-pass-check')).ok, true)
    assert.equal((await authenticateAdminCredentials('unknown-user', 'test-pass-check')).ok, false)
    assert.equal((await authenticateAdminCredentials('admin', 'wrong-pass')).ok, false)
  } finally {
    if (prevDb === undefined) delete process.env.MONGODB_URI
    else process.env.MONGODB_URI = prevDb
    if (prevHash === undefined) delete process.env.ADMIN_PASSWORD_HASH
    else process.env.ADMIN_PASSWORD_HASH = prevHash
    if (prevUser === undefined) delete process.env.ADMIN_USERNAME
    else process.env.ADMIN_USERNAME = prevUser
  }
})
