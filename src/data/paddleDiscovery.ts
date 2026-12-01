import type { Paddle } from '../types/paddle.ts'
import { AUTO_MATCH_SCORE, matchPaddle, similarPaddles } from './paddleMatch.ts'

/** Store discovery: on a brand's hourly run, read each of its store feeds and list products not in the catalog
 *  for review in /debug/paddle. Nothing is added to paddle.json automatically. */

export type StoreFeed = { brand: string; origin: string; currency: string }
export type StoreProduct = { title: string; url: string; price: number; currency: string; image: string }
export type CandidateStatus = 'new' | 'rejected' | 'added'
export type PaddleCandidate = StoreProduct & {
  brand: string
  status: CandidateStatus
  firstSeen: string
  lastSeen: string
  paddleId?: string
  similar?: { id: string; model: string; score: number }[]
}
/** Keyed by product URL. */
export type CandidateStore = Record<string, PaddleCandidate>

/** Unreviewed candidates no longer listed by the store are dropped after this long. */
const STALE_MS = 30 * 86_400_000
const PAGES = 2

const INCLUDE = /\b(paddles?|v[oợ]t|racket)\b/i
const EXCLUDE = /\b(grips?|overgrips?|covers?|case|bags?|backpacks?|balls?|edge ?guard|tape|lead|bundle|combo|set of|nets?|shirts?|tees?|hats?|caps?|socks?|shoes?|towels?|gift ?card|stickers?|replacement|sleeve|wristband|bracelet|keychain|hoodie|shorts|skirt|bottle|accessor(y|ies))\b/i
/** Paddle products only: grips, bags, balls and bundles are left out. */
export const isPaddleProduct = (text: string) => INCLUDE.test(text) && !EXCLUDE.test(text)

const normUrl = (url: string) => { try { const u = new URL(url); return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`.toLowerCase() } catch { return url } }

/** One feed per store domain already used by the brand's paddles; currency is the one most of them use. */
export function storeFeeds(paddles: Paddle[], brand: string): StoreFeed[] {
  const byOrigin = new Map<string, Map<string, number>>()
  for (const p of paddles) {
    if (p.brand !== brand) continue
    let origin: string
    try { origin = new URL(p.sourceUrl).origin } catch { continue }
    const counts = byOrigin.get(origin) ?? new Map<string, number>()
    counts.set(p.currency, (counts.get(p.currency) ?? 0) + 1)
    byOrigin.set(origin, counts)
  }
  return [...byOrigin].map(([origin, counts]) => ({ brand, origin, currency: [...counts].sort((a, b) => b[1] - a[1])[0][0] }))
}

type ShopifyProduct = { title?: string; handle?: string; product_type?: string; tags?: string[] | string; variants?: { price?: string }[]; images?: { src?: string }[] }
type WooProduct = { name?: string; permalink?: string; categories?: { name?: string }[]; prices?: { price?: string; currency_code?: string; currency_minor_unit?: number }; images?: { src?: string }[] }

/** Shopify /products.json → paddle products (lowest variant price, in the store's currency). */
export function parseShopify(body: unknown, feed: StoreFeed): StoreProduct[] {
  const products = (body as { products?: ShopifyProduct[] } | null)?.products
  if (!Array.isArray(products)) return []
  return products.flatMap(p => {
    const tags = Array.isArray(p.tags) ? p.tags.join(' ') : p.tags ?? ''
    if (!p.title || !p.handle || !isPaddleProduct(`${p.title} ${p.product_type ?? ''} ${tags}`)) return []
    const prices = (p.variants ?? []).map(v => Number(v.price)).filter(n => Number.isFinite(n) && n > 0)
    if (!prices.length) return []
    return [{ title: p.title.trim(), url: `${feed.origin}/products/${p.handle}`, price: Math.min(...prices), currency: feed.currency, image: p.images?.[0]?.src ?? '' }]
  })
}

/** WooCommerce Store API /wp-json/wc/store/v1/products → paddle products (prices are in minor units). */
export function parseWoo(body: unknown, feed: StoreFeed): StoreProduct[] {
  if (!Array.isArray(body)) return []
  return (body as WooProduct[]).flatMap(p => {
    const cats = (p.categories ?? []).map(c => c.name ?? '').join(' ')
    if (!p.name || !p.permalink || !isPaddleProduct(`${p.name} ${cats}`)) return []
    const minor = Number(p.prices?.currency_minor_unit ?? 0)
    const price = Number(p.prices?.price) / 10 ** minor
    if (!Number.isFinite(price) || price <= 0) return []
    return [{ title: p.name.replace(/<[^>]+>/g, '').trim(), url: p.permalink, price, currency: (p.prices?.currency_code || feed.currency).toUpperCase(), image: p.images?.[0]?.src ?? '' }]
  })
}

export type FetchJson = (url: string) => Promise<unknown | null>

/** Shopify first, then WooCommerce; up to PAGES pages each. Empty when the store has neither feed. */
export async function fetchStoreProducts(feed: StoreFeed, fetchJson: FetchJson): Promise<{ products: StoreProduct[]; platform: 'shopify' | 'woocommerce' | null }> {
  const read = async (page: (n: number) => string, parse: (body: unknown) => StoreProduct[] | null) => {
    const all: StoreProduct[] = []
    for (let n = 1; n <= PAGES; n++) {
      const body = await fetchJson(page(n)).catch(() => null)
      const products = body === null ? null : parse(body)
      if (products === null) return n === 1 ? null : all
      all.push(...products)
      if (!rawCount(body)) break
    }
    return all
  }
  const shopify = await read(n => `${feed.origin}/products.json?limit=250&page=${n}`, b => Array.isArray((b as { products?: unknown })?.products) ? parseShopify(b, feed) : null)
  if (shopify) return { products: shopify, platform: 'shopify' }
  const woo = await read(n => `${feed.origin}/wp-json/wc/store/v1/products?per_page=100&page=${n}`, b => Array.isArray(b) ? parseWoo(b, feed) : null)
  if (woo) return { products: woo, platform: 'woocommerce' }
  return { products: [], platform: null }
}
const rawCount = (body: unknown) => Array.isArray(body) ? body.length : ((body as { products?: unknown[] })?.products?.length ?? 0)

/** True when the product is already in the catalog: same URL, an exact/unique name match, or a >80% similar name. */
export function isKnown(paddles: Paddle[], brand: string, product: StoreProduct): boolean {
  const url = normUrl(product.url)
  if (paddles.some(p => normUrl(p.sourceUrl) === url)) return true
  if (matchPaddle(paddles, brand, product.title).paddle) return true
  return (similarPaddles(paddles, brand, product.title, 1)[0]?.score ?? 0) > AUTO_MATCH_SCORE
}

/** Merge a brand's store products into the candidate list. Reviewed (rejected/added) entries keep their status;
 *  unreviewed ones that now match the catalog, or have not been seen for 30 days, are removed. */
export function mergeCandidates(store: CandidateStore, paddles: Paddle[], brand: string, products: StoreProduct[], now: Date): { store: CandidateStore; added: number } {
  const next: CandidateStore = { ...store }
  const iso = now.toISOString()
  let added = 0
  const seen = new Set<string>()
  for (const product of products) {
    if (seen.has(product.url)) continue
    seen.add(product.url)
    const existing = next[product.url]
    if (existing && existing.status !== 'new') { next[product.url] = { ...existing, ...product, lastSeen: iso, status: existing.status }; continue }
    if (isKnown(paddles, brand, product)) { delete next[product.url]; continue }
    const similar = similarPaddles(paddles, brand, product.title).map(c => ({ id: c.id, model: c.model, score: c.score }))
    if (!existing) added++
    next[product.url] = { ...product, brand, status: 'new', firstSeen: existing?.firstSeen ?? iso, lastSeen: iso, ...(similar.length ? { similar } : {}) }
  }
  for (const [key, c] of Object.entries(next)) {
    if (c.brand === brand && c.status === 'new' && !seen.has(key) && now.getTime() - Date.parse(c.lastSeen) > STALE_MS) delete next[key]
  }
  return { store: next, added }
}
