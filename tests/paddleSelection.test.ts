import { expect, test } from 'vitest'
import { selectFeaturedPaddles } from '../src/data/paddles.ts'
import type { Paddle } from '../src/types/paddle.ts'

const paddle = (brand: string, id: string): Paddle => ({ id, brand, model: id, originalPrice: 1, currency: 'USD', exchangeRateToPhp: 1, pricePhp: 1, specs: '', productReference: '', sourceUrl: 'https://example.com' })

test('selects the first six distinct brands in catalog order without inventing rankings', () => {
  const items = [paddle('Sypik', 's1'), paddle('sypik', 's2'), paddle('Selkirk', 's3'), ...['Vole', 'JOOLA', 'Gearbox', 'CRBN', 'Six Zero'].map((brand, i) => paddle(brand, `p${i}`))]
  expect(selectFeaturedPaddles(items).map(p => p.id)).toEqual(['s1', 's3', 'p0', 'p1', 'p2', 'p3'])
  expect(items).toHaveLength(8)
})

test('a short or empty catalog returns only the available distinct brands', () => {
  expect(selectFeaturedPaddles([])).toEqual([])
  expect(selectFeaturedPaddles([paddle('Vole', 'v1'), paddle(' VOLE ', 'v2')])).toHaveLength(1)
})
