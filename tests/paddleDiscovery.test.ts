import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { fetchStoreProducts, isPaddleProduct, mergeCandidates, parseShopify, parseWoo, storeFeeds, type CandidateStore, type StoreProduct } from '../src/data/paddleDiscovery.ts'
import { reviewCandidate, type CandidateDeps } from '../scripts/lib/paddleCandidates.ts'
import { readPaddles, writePaddles } from '../scripts/lib/paddles.ts'
import type { Paddle } from '../src/types/paddle.ts'

const base = { originalPrice: 200, currency: 'USD', exchangeRateToPhp: 58, pricePhp: 11600, specs: '', productReference: '' }
const catalog: Paddle[] = [
  { id: 'perseus', brand: 'JOOLA', model: 'JOOLA Ben Johns Perseus 16mm', ...base, sourceUrl: 'https://joola.com/products/perseus' },
  { id: 'scorpeus', brand: 'JOOLA', model: 'Scorpeus 3', ...base, sourceUrl: 'https://joola.com' },
  { id: 'luxx', brand: 'Selkirk', model: 'LUXX Control Air', ...base, currency: 'MYR', sourceUrl: 'https://asia.selkirk.com/products/luxx' },
]
const feed = { brand: 'JOOLA', origin: 'https://joola.com', currency: 'USD' }
const product = (title: string, handle: string, price = 199.95): StoreProduct => ({ title, url: `https://joola.com/products/${handle}`, price, currency: 'USD', image: '' })

test('storeFeeds uses each brand domain with its most common currency', () => {
  expect(storeFeeds(catalog, 'JOOLA')).toEqual([{ brand: 'JOOLA', origin: 'https://joola.com', currency: 'USD' }])
  expect(storeFeeds(catalog, 'Selkirk')).toEqual([{ brand: 'Selkirk', origin: 'https://asia.selkirk.com', currency: 'MYR' }])
})

test('only paddles pass the product filter', () => {
  expect(isPaddleProduct('Hyperion 3S 16mm Pickleball Paddle')).toBe(true)
  expect(isPaddleProduct('Vợt Pickleball Sypik Triton')).toBe(true)
  expect(isPaddleProduct('Paddle Overgrip 3-pack')).toBe(false)
  expect(isPaddleProduct('Paddle Cover')).toBe(false)
  expect(isPaddleProduct('Pickleball Balls')).toBe(false)
})

test('parses Shopify and WooCommerce feeds', () => {
  const shopify = { products: [
    { title: 'Hyperion 3S Paddle', handle: 'hyperion-3s', product_type: 'Paddles', variants: [{ price: '249.95' }, { price: '219.95' }], images: [{ src: 'https://cdn/h.png' }] },
    { title: 'Tour Grip', handle: 'grip', product_type: 'Paddle Accessories', variants: [{ price: '9' }] },
  ] }
  expect(parseShopify(shopify, feed)).toEqual([{ title: 'Hyperion 3S Paddle', url: 'https://joola.com/products/hyperion-3s', price: 219.95, currency: 'USD', image: 'https://cdn/h.png' }])
  const woo = [{ name: 'Wika Pro Paddle', permalink: 'https://wikasports.my/p/pro', categories: [{ name: 'Paddles' }], prices: { price: '89900', currency_code: 'MYR', currency_minor_unit: 2 }, images: [] }]
  expect(parseWoo(woo, { brand: 'Wika', origin: 'https://wikasports.my', currency: 'MYR' })).toEqual([{ title: 'Wika Pro Paddle', url: 'https://wikasports.my/p/pro', price: 899, currency: 'MYR', image: '' }])
})

test('fetchStoreProducts falls back from Shopify to WooCommerce, or reports no feed', async () => {
  const calls: string[] = []
  const woo = await fetchStoreProducts(feed, async (url) => { calls.push(url); return url.includes('/wp-json/') && url.endsWith('page=1') ? [{ name: 'X Paddle', permalink: 'https://joola.com/x', prices: { price: '100', currency_code: 'USD' } }] : url.includes('/wp-json/') ? [] : null })
  expect(woo.platform).toBe('woocommerce')
  expect(woo.products.map(p => p.title)).toEqual(['X Paddle'])
  expect(calls[0]).toBe('https://joola.com/products.json?limit=250&page=1')
  expect((await fetchStoreProducts(feed, async () => null)).platform).toBeNull()
})

test('merge lists only unknown paddles, keeps reviewed status, drops stale unreviewed ones', () => {
  const now = new Date('2026-12-01T00:00:00Z')
  const products = [
    product('Ben Johns Perseus 16mm Pickleball Paddle', 'perseus-16'), // name match → known
    product('Anything', 'perseus'), // same URL as catalog → known
    product('Hyperion 3S Paddle', 'hyperion-3s'),
    product('Scorpeus 4 Paddle', 'scorpeus-4'),
  ]
  const old: CandidateStore = {
    'https://joola.com/products/rejected': { ...product('Old Paddle', 'rejected'), brand: 'JOOLA', status: 'rejected', firstSeen: '2026-01-01', lastSeen: '2026-01-01' },
    'https://joola.com/products/gone': { ...product('Gone Paddle', 'gone'), brand: 'JOOLA', status: 'new', firstSeen: '2026-01-01', lastSeen: '2026-01-01T00:00:00Z' },
  }
  const { store, added } = mergeCandidates(old, catalog, 'JOOLA', [...products, product('Old Paddle', 'rejected')], now)
  expect(added).toBe(2)
  expect(Object.keys(store).sort()).toEqual(['https://joola.com/products/hyperion-3s', 'https://joola.com/products/rejected', 'https://joola.com/products/scorpeus-4'])
  expect(store['https://joola.com/products/rejected'].status).toBe('rejected')
  expect(store['https://joola.com/products/scorpeus-4'].similar?.[0].id).toBe('scorpeus')
})

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

test('add creates the paddle with PHP price and image; reject/restore only change status', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paddle-cand-')); dirs.push(dir)
  const path = join(dir, 'paddle.json'); writePaddles(path, structuredClone(catalog))
  const A = 'https://joola.com/products/hyperion-3s', B = 'https://joola.com/products/other'
  let store: CandidateStore = {
    [A]: { ...product('Hyperion 3S Paddle', 'hyperion-3s', 200), image: 'https://cdn/h.png', brand: 'JOOLA', status: 'new', firstSeen: '', lastSeen: '' },
    [B]: { ...product('Other Paddle', 'other'), brand: 'JOOLA', status: 'new', firstSeen: '', lastSeen: '' },
  }
  const images: string[] = []
  const deps: CandidateDeps = { load: async () => structuredClone(store), save: async (s) => { store = s }, rates: async () => ({ USD: 58.5 }), image: async (_p, id, url) => { images.push(`${id} ${url}`) } }

  const added = await reviewCandidate(path, A, 'add', deps)
  const paddle = readPaddles(path).at(-1)!
  expect(paddle).toMatchObject({ brand: 'JOOLA', model: 'Hyperion 3S Paddle', originalPrice: 200, currency: 'USD', exchangeRateToPhp: 58.5, pricePhp: 11700, sourceUrl: A })
  expect(images).toEqual([`${paddle.id} https://cdn/h.png`])
  expect(store[A]).toMatchObject({ status: 'added', paddleId: paddle.id })
  expect(added.paddles).toHaveLength(4)
  await expect(reviewCandidate(path, A, 'add', deps)).rejects.toThrow('already added')

  await reviewCandidate(path, B, 'reject', deps)
  expect(store[B].status).toBe('rejected')
  await reviewCandidate(path, B, 'restore', deps)
  expect(store[B].status).toBe('new')
  expect(readPaddles(path)).toHaveLength(4)
})
