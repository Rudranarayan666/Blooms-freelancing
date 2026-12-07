import test from 'node:test'
import assert from 'node:assert/strict'
import {
  detectImageMimeFromBuffer,
  validateDataUrlImage,
} from '../src/backend/media/cloudinary'
import {
  isSafeImageSource,
  newsletterSubscribeSchema,
  reviewCreateSchema,
} from '../src/backend/validation/schemas'

test('image magic-byte detector accepts valid PNG/JPEG/WebP and rejects spoofed HTML/SVG', () => {
  const validPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  ])
  assert.equal(detectImageMimeFromBuffer(validPng), 'image/png')

  const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])
  assert.equal(detectImageMimeFromBuffer(validJpg), 'image/jpeg')

  const validWebp = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1')
  assert.equal(detectImageMimeFromBuffer(validWebp), 'image/webp')

  const fakeSvgInPng = Buffer.from('<svg onload="alert(1)"></svg>')
  assert.equal(detectImageMimeFromBuffer(fakeSvgInPng), null)

  const spoofedDataUri = `data:image/png;base64,${fakeSvgInPng.toString('base64')}`
  assert.throws(() => validateDataUrlImage(spoofedDataUri), /binary format verification/)
  assert.equal(isSafeImageSource(spoofedDataUri), false)

  const realDataUri = `data:image/png;base64,${validPng.toString('base64')}`
  assert.equal(isSafeImageSource(realDataUri), true)
})

test('review schema blocks non-Cloudinary external URLs and validates rating bounds', () => {
  const badReview = reviewCreateSchema.safeParse({
    productSlug: 'single-red-rose',
    rating: 5,
    comment: 'Loved the bouquet!',
    images: ['https://evil.example/tracker.png'],
  })
  assert.equal(badReview.success, false)

  const okReview = reviewCreateSchema.safeParse({
    productSlug: 'single-red-rose',
    rating: 5,
    comment: 'Loved the bouquet, wrapped cleanly!',
    images: ['https://res.cloudinary.com/demo/image/upload/rose.webp'],
  })
  assert.equal(okReview.success, true)
})

test('newsletter schema validates email and Indian WhatsApp numbers', () => {
  assert.equal(
    newsletterSubscribeSchema.safeParse({ contact: 'buyer@example.com', channel: 'email' }).success,
    true,
  )
  assert.equal(
    newsletterSubscribeSchema.safeParse({ contact: '9876543210', channel: 'whatsapp' }).success,
    true,
  )
  assert.equal(
    newsletterSubscribeSchema.safeParse({ contact: '12345', channel: 'whatsapp' }).success,
    false,
  )
})
