import { expect, test } from 'vitest'
import { facetCounts, indexPaddles, matches, paddleFacets } from '../src/data/paddleFacets.ts'
import type { Paddle } from '../src/types/paddle.ts'

const base = { originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, productReference: '', sourceUrl: '' }
const paddles: Paddle[] = [
  { ...base, id: 'a', brand: 'Sypik', model: 'Triton 5 Pro', pricePhp: 14141.7, specs: 'Face: Carbon T700; Core: PP Honeycomb; Weight: 7.5-8.2 oz' },
  { ...base, id: 'b', brand: 'Selkirk', model: 'OMNI', pricePhp: 18989, specs: 'Core: 16mm PureFoam; Shapes: Widebody / Elongated' },
  { ...base, id: 'c', brand: 'Franklin Sports', model: 'Activator Wooden Paddle', pricePhp: 1500, specs: '7-ply wood construction; Beginner recreational' },
  { ...base, id: 'd', brand: 'JOOLA', model: 'Perseus Pro V', pricePhp: 17000, specs: 'Thickness: 14mm / 16mm; Elongated' },
]

test('derives thickness, shape, weight, material, core, feel, level and price from specs', () => {
  expect(paddleFacets(paddles[0])).toMatchObject({ weight: ['Lightweight (< 7.8 oz)', 'Midweight (7.8–8.2 oz)'], face: ['Carbon fiber'], core: ['Polymer honeycomb'], price: ['₱10,000–14,999'], level: ['Pro / tournament'] })
  const omni = paddleFacets(paddles[1])
  expect(omni.thickness).toEqual(['16mm'])
  expect(omni.shape).toEqual(expect.arrayContaining(['Elongated', 'Widebody']))
  expect(omni.feel).toEqual(expect.arrayContaining(['Control', 'Soft / foam']))
  expect(paddleFacets(paddles[2])).toMatchObject({ face: ['Wood'], level: ['Beginner / recreational'], price: ['Under ₱5,000'] })
  expect(paddleFacets(paddles[3]).thickness).toEqual(['14mm', '16mm'])
})

test('keywords AND together, values OR within a facet, facets AND across', () => {
  const entries = indexPaddles(paddles)
  const ids = (q: string, s: Parameters<typeof matches>[2]) => entries.filter(e => matches(e, q, s)).map(e => e.paddle.id)
  expect(ids('carbon t700', {})).toEqual(['a'])
  expect(ids('', { thickness: ['16mm'] })).toEqual(['b', 'd'])
  expect(ids('', { brand: ['Sypik', 'JOOLA'] })).toEqual(['a', 'd'])
  expect(ids('', { thickness: ['16mm'], shape: ['Widebody'] })).toEqual(['b'])
  expect(ids('perseus', { thickness: ['14mm'] })).toEqual(['d'])
})

test('facet counts ignore their own selection but apply the others', () => {
  const counts = facetCounts(indexPaddles(paddles), '', { brand: ['JOOLA'], thickness: ['16mm'] })
  expect(counts.brand.find(v => v.value === 'Selkirk')?.count).toBe(1)
  expect(counts.brand.find(v => v.value === 'Sypik')?.count).toBe(0)
  expect(counts.thickness).toEqual([{ value: '14mm', count: 1 }, { value: '16mm', count: 1 }])
})
