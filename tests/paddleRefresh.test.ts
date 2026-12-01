import { expect, test } from 'vitest'
import { applyUpdates, brandsForHour, cleanSpecs, extractPrice, manilaHour, pageText, refreshPaddles, sha256, type RefreshDeps } from '../src/data/paddleRefresh.ts'
import type { Paddle } from '../src/types/paddle.ts'

const paddle = (over: Partial<Paddle>): Paddle => ({
  id: 'p', brand: 'JOOLA', model: 'Perseus', originalPrice: 200, currency: 'USD', exchangeRateToPhp: 58, pricePhp: 11600,
  specs: 'Face: Carbon', productReference: '', sourceUrl: 'https://joola.com/products/perseus', ...over,
})
const ld = (data: unknown) => `<html><head><script type="application/ld+json">${JSON.stringify(data)}</script></head><body><h1>Perseus</h1><p>Core: 16mm</p></body></html>`
const deps = (over: Partial<RefreshDeps> = {}): RefreshDeps => ({
  rates: { USD: 58 }, fetchPage: async () => null, refineSpecs: async () => null, state: {}, maxAi: 5, now: new Date('2026-12-01T00:00:00Z'), ...over,
})

test('each brand owns one Manila hour; JOOLA 1 AM, Sypik 2 AM, unknown brands after the list', () => {
  const brands = ['Sypik', 'Zocker', 'JOOLA', 'Acme']
  expect(manilaHour(new Date('2026-12-01T17:00:00Z'))).toBe(1)
  expect(brandsForHour(brands, 0)).toEqual([])
  expect(brandsForHour(brands, 1)).toEqual(['JOOLA'])
  expect(brandsForHour(brands, 2)).toEqual(['Sypik'])
  expect(brandsForHour(brands, 3)).toEqual(['Zocker'])
  expect(brandsForHour(brands, 4)).toEqual(['Acme'])
})

test('extractPrice reads JSON-LD offers (lowest), @graph, AggregateOffer and meta tags', () => {
  expect(extractPrice(ld({ '@type': 'Product', offers: [{ price: '249.95', priceCurrency: 'USD' }, { price: '199.95', priceCurrency: 'USD' }] }))).toEqual({ amount: 199.95, currency: 'USD' })
  expect(extractPrice(ld({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'Product', offers: { '@type': 'AggregateOffer', lowPrice: 1220, priceCurrency: 'myr' } }] }))).toEqual({ amount: 1220, currency: 'MYR' })
  expect(extractPrice('<meta property="product:price:amount" content="5,700,000"><meta property="product:price:currency" content="VND">')).toEqual({ amount: 5700000, currency: 'VND' })
  expect(extractPrice('<p>$199</p>')).toBeNull()
})

test('pageText drops scripts and tags; cleanSpecs keeps one spec line', () => {
  expect(pageText('<style>x{}</style><p>Face:&nbsp;Carbon</p><script>a()</script>')).toBe('Face: Carbon')
  expect(cleanSpecs('Specs: Face: T700; Core: 16mm\nextra')).toBe('Face: T700; Core: 16mm')
  expect(cleanSpecs('I could not find specs')).toBeNull()
})

test('updates price, rate and specs; records the page hash', async () => {
  const html = ld({ '@type': 'Product', offers: { price: 220, priceCurrency: 'USD' } })
  const r = await refreshPaddles([paddle({})], deps({ rates: { USD: 59 }, fetchPage: async () => html, refineSpecs: async () => 'Face: Carbon; Core: 16mm' }))
  expect(r.updates.get('p')).toEqual({ originalPrice: 220, exchangeRateToPhp: 59, pricePhp: 12980, specs: 'Face: Carbon; Core: 16mm' })
  expect(r.state.p.hash).toBe(await sha256(pageText(html)))
})

test('price changes under ₱100 are skipped, rate-only updates still apply for homepage sources', async () => {
  const small = await refreshPaddles([paddle({})], deps({ rates: { USD: 58.4 } })) // +80
  expect(small.updates.size).toBe(0)
  expect(small.log[0]).toContain('price change under ₱100 (+80)')
  const home = await refreshPaddles([paddle({ sourceUrl: 'https://joola.com' })], deps({ rates: { USD: 60 }, fetchPage: async () => { throw new Error('not called') } }))
  expect(home.updates.get('p')).toEqual({ exchangeRateToPhp: 60, pricePhp: 12000 })
})

test('ignores prices in another currency or too far off; unchanged page skips the AI', async () => {
  const other = ld({ '@type': 'Product', offers: { price: 300, priceCurrency: 'CAD' } })
  const far = ld({ '@type': 'Product', offers: { price: 20, priceCurrency: 'USD' } })
  let calls = 0
  const refine = async () => { calls++; return 'Face: Carbon' }
  const r1 = await refreshPaddles([paddle({})], deps({ fetchPage: async () => other, refineSpecs: refine }))
  expect(r1.updates.size).toBe(0)
  expect(r1.log[0]).toContain('page price is CAD')
  const r2 = await refreshPaddles([paddle({})], deps({ fetchPage: async () => far, refineSpecs: refine, state: { p: { hash: await sha256(pageText(far)), checkedAt: '' } } }))
  expect(r2.updates.size).toBe(0)
  expect(calls).toBe(1)
})

test('AI calls stop at maxAi; applyUpdates merges by id', async () => {
  const html = ld({ '@type': 'Product', offers: { price: 200, priceCurrency: 'USD' } })
  const r = await refreshPaddles([paddle({ id: 'a' }), paddle({ id: 'b' })], deps({ maxAi: 1, fetchPage: async () => html, refineSpecs: async () => 'Face: Raw Carbon' }))
  expect([...r.updates.keys()]).toEqual(['a'])
  expect(r.log[1]).toContain('specs deferred')
  expect(applyUpdates([paddle({ id: 'a' }), paddle({ id: 'c' })], r.updates).map(p => p.specs)).toEqual(['Face: Raw Carbon', 'Face: Carbon'])
})
