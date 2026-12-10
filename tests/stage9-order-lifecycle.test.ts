import test from 'node:test'
import assert from 'node:assert/strict'
import { getPrepaidOrderExpiryMs } from '../src/backend/config/env'

const HOUR = 60 * 60 * 1000

test('prepaid order expiry defaults to 24 hours', () => {
  const previous = process.env.PREPAID_ORDER_EXPIRY_HOURS
  delete process.env.PREPAID_ORDER_EXPIRY_HOURS
  try {
    assert.equal(getPrepaidOrderExpiryMs(), 24 * HOUR)
  } finally {
    if (previous === undefined) delete process.env.PREPAID_ORDER_EXPIRY_HOURS
    else process.env.PREPAID_ORDER_EXPIRY_HOURS = previous
  }
})

test('prepaid order expiry reads the configured hour value', () => {
  const previous = process.env.PREPAID_ORDER_EXPIRY_HOURS
  try {
    process.env.PREPAID_ORDER_EXPIRY_HOURS = '48'
    assert.equal(getPrepaidOrderExpiryMs(), 48 * HOUR)

    process.env.PREPAID_ORDER_EXPIRY_HOURS = '2.9'
    assert.equal(getPrepaidOrderExpiryMs(), 2 * HOUR)
  } finally {
    if (previous === undefined) delete process.env.PREPAID_ORDER_EXPIRY_HOURS
    else process.env.PREPAID_ORDER_EXPIRY_HOURS = previous
  }
})

test('prepaid order expiry clamps unsafe values and ignores garbage', () => {
  const previous = process.env.PREPAID_ORDER_EXPIRY_HOURS
  try {
    process.env.PREPAID_ORDER_EXPIRY_HOURS = '1000'
    assert.equal(getPrepaidOrderExpiryMs(), 168 * HOUR)

    process.env.PREPAID_ORDER_EXPIRY_HOURS = '0'
    assert.equal(getPrepaidOrderExpiryMs(), 24 * HOUR)

    process.env.PREPAID_ORDER_EXPIRY_HOURS = '-5'
    assert.equal(getPrepaidOrderExpiryMs(), 24 * HOUR)

    process.env.PREPAID_ORDER_EXPIRY_HOURS = 'not-a-number'
    assert.equal(getPrepaidOrderExpiryMs(), 24 * HOUR)
  } finally {
    if (previous === undefined) delete process.env.PREPAID_ORDER_EXPIRY_HOURS
    else process.env.PREPAID_ORDER_EXPIRY_HOURS = previous
  }
})
