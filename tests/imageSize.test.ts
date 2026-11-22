import sharp from 'sharp'
import { expect, test } from 'vitest'
import { imageInfo } from '../scripts/lib/imageSize.ts'

const make = (format: 'png' | 'jpeg' | 'webp', opts: object = {}) =>
  sharp({ create: { width: 37, height: 21, channels: 3, background: '#16a34a' } }).toFormat(format, opts).toBuffer()

test.each([
  ['png', {}, 'image/png'],
  ['jpeg', {}, 'image/jpeg'],
  ['webp', {}, 'image/webp'],
  ['webp', { lossless: true }, 'image/webp'],
] as const)('reads %s %o header size', async (format, opts, type) => {
  expect(imageInfo(await make(format, opts))).toEqual({ width: 37, height: 21, type })
})

test('unknown data returns null', () => {
  expect(imageInfo(new TextEncoder().encode('<html>not an image</html>'))).toBeNull()
})
