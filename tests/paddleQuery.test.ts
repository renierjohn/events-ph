import { describe, expect, test } from 'vitest'
import { paddleListHref, paddleTitle, parsePaddleQuery, searchPaddles, suggestPaddleSearches } from '../src/data/paddleQuery.ts'
import type { Paddle } from '../src/types/paddle.ts'

const paddle = (id: string, brand: string, model: string, pricePhp: number, specs = ''): Paddle => ({ id, brand, model, originalPrice: pricePhp, currency: 'PHP', exchangeRateToPhp: 1, pricePhp, specs, productReference: '', sourceUrl: '' })
const paddles = [
  paddle('a', 'Selkirk', 'Selkirk OMNI', 9000, '16mm | PureFoam core | T700 carbon | Elongated'),
  paddle('b', 'Joola', 'Perseus', 12000, '14mm | Polymer honeycomb | Carbon'),
  paddle('c', 'Six Zero', 'Double Black Diamond', 4000, '16mm | Fiberglass'),
]
const ids = (q: string) => searchPaddles(paddles, q).results.map(p => p.id)

describe('paddle query fan-out', () => {
  test('"popular paddles" returns every paddle', () => {
    expect(ids('popular paddles')).toEqual(['a', 'b', 'c'])
    expect(parsePaddleQuery('popular paddles')).toMatchObject({ text: '', scope: 'paddles', labels: ['Popular'] })
  })
  test('cheap sorts by price; premium the other way', () => {
    expect(ids('cheap paddles')).toEqual(['c', 'a', 'b'])
    expect(ids('premium paddle')).toEqual(['b', 'a', 'c'])
  })
  test('price ceiling: under 10k, below ₱5,000', () => {
    expect(ids('paddles under 10k').sort()).toEqual(['a', 'c'])
    expect(ids('below ₱5,000')).toEqual(['c'])
  })
  test('spec words become facet filters', () => {
    expect(ids('soft paddles')).toEqual(['a'])
    expect(ids('foam')).toEqual(['a'])
    expect(ids('hard paddle')).toEqual(['b'])
    expect(ids('carbon')).toEqual(['a', 'b'])
    expect(ids('fiberglass 16mm')).toEqual(['c'])
    expect(ids('elongated soft carbon paddle')).toEqual(['a'])
    expect(parsePaddleQuery('soft carbon')).toMatchObject({ text: '', scope: 'paddles', selection: { feel: ['Soft / foam'], face: ['Carbon fiber'] }, labels: ['Soft feel', 'Carbon face'] })
  })
  test('See-all link carries keywords, facets, price buckets and sort', () => {
    expect(paddleListHref(parsePaddleQuery('cheap soft paddles under 10k'))).toBe('/paddles?feel=Soft+%2F+foam&price=Under+%E2%82%B15%2C000&price=%E2%82%B15%2C000%E2%80%939%2C999&sort=price-asc')
    expect(paddleListHref(parsePaddleQuery('popular paddles'))).toBe('/paddles')
    expect(paddleListHref(parsePaddleQuery('selkirk'))).toBe('/paddles?q=selkirk')
  })
  test('keywords still filter', () => {
    expect(ids('best 16mm paddle').sort()).toEqual(['a', 'c'])
    expect(ids('selkirk')).toEqual(['a'])
  })
  test('a courts query returns no paddles', () => {
    expect(ids('pickleball courts in cebu')).toEqual([])
  })
})

test('paddleTitle drops a repeated brand', () => {
  expect(paddleTitle({ brand: 'Selkirk', model: 'Selkirk OMNI' })).toBe('Selkirk OMNI')
  expect(paddleTitle({ brand: 'Joola', model: 'Perseus' })).toBe('Joola Perseus')
})

describe('suggestPaddleSearches', () => {
  const qs = (q: string) => suggestPaddleSearches(paddles, q).map(s => `${s.q} (${s.count}) ${s.label}`)
  test('completes a spec word', () => {
    expect(qs('so')).toEqual(['soft paddles (1) Soft feel'])
    expect(qs('fo')).toEqual(['foam paddles (1) Foam core'])
  })
  test('offers the typed spec search itself, keeping earlier words', () => {
    expect(qs('soft')).toEqual(['soft paddles (1) Soft feel'])
    expect(qs('16mm fi')).toEqual(['16mm fiberglass paddles (1) Fiberglass face · 16mm core'])
  })
  test('nothing for non-spec text or specs no paddle has', () => {
    expect(qs('cebu')).toEqual([])
    expect(qs('kevlar')).toEqual([])
    expect(qs('')).toEqual([])
  })
})
