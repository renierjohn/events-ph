import { expect, test } from 'vitest'
import { paddleShareMetaFor, paddleShareQuery } from '../src/data/paddleShare.ts'
import type { Paddle } from '../src/types/paddle.ts'

const base = { originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, productReference: '', sourceUrl: 'https://example.com' }
const img = (id: string) => ({ file: 'aabbccddee.webp', src: `/paddles/${id}/aabbccddee.webp`, sourceUrl: '' })
const catalog: Paddle[] = [
  { ...base, id: 'omni', brand: 'Selkirk', model: 'OMNI', pricePhp: 18989, specs: 'Core: 16mm PureFoam; Shape: Widebody', image: img('omni') },
  { ...base, id: 'g2', brand: 'Gearbox', model: 'G2 Elongated', pricePhp: 7000, specs: 'Thickness: 14mm; Elongated', image: img('g2') },
  { ...base, id: 'wood', brand: 'Franklin Sports', model: 'Activator Wooden', pricePhp: 1500, specs: 'Wood construction; Beginner' },
]

test('no filters → no dynamic meta', () => {
  expect(paddleShareMetaFor(catalog, new URLSearchParams('sort=price-asc'))).toBeNull()
})

test('share query keeps only result-changing params', () => {
  expect(paddleShareQuery(new URLSearchParams('q=+carbon+&brand=Selkirk&utm_source=fb&sort=price-desc'))).toBe('q=carbon&brand=Selkirk')
  expect(paddleShareQuery(new URLSearchParams('sort=relevance'))).toBe('sort=relevance')
})

test('filtered meta uses the first result image and describes the filters', () => {
  const meta = paddleShareMetaFor(catalog, new URLSearchParams('thickness=16mm&thickness=14mm&sort=price-asc'))!
  expect(meta.count).toBe(2)
  expect(meta.title).toBe('2 Pickleball Paddles: 16mm, 14mm | Events PH')
  expect(meta.image).toBe('/paddles/g2/aabbccddee.webp')
  expect(meta.imageAlt).toBe('Gearbox G2 Elongated')
  expect(meta.description).toContain('G2 Elongated, OMNI')
})

test('falls back to the next result with an image, then the banner', () => {
  expect(paddleShareMetaFor(catalog, new URLSearchParams('sort=price-asc&q=e'))!.image).toBe('/paddles/g2/aabbccddee.webp')
  expect(paddleShareMetaFor(catalog, new URLSearchParams('q=wooden'))!.image).toBe('/images/paddles-banner.png')
  expect(paddleShareMetaFor(catalog, new URLSearchParams('q=zzz'))!.image).toBe('/images/paddles-banner.png')
})
