import sharp from 'sharp'
import { expect, test } from 'vitest'
import { toWebpUnder } from '../scripts/lib/webp.ts'

test('converts large noisy image to webp under 200KB', async () => {
  const w = 3000
  const h = 2000
  const raw = Buffer.alloc(w * h * 3)
  for (let i = 0; i < raw.length; i++) raw[i] = (Math.random() * 256) | 0
  const png = await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer()
  const out = await toWebpUnder(png)
  expect(out.length).toBeLessThanOrEqual(200_000)
  expect((await sharp(out).metadata()).format).toBe('webp')
}, 60_000)
