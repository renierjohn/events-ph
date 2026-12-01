import type { Paddle, PaddleInput } from '../types/paddle.ts'

/** Hourly refresh of paddle.json: each brand owns one Manila hour (1 AM = first brand, 2 AM = second, …). */
export const REFRESH_ORDER = ['JOOLA', 'Sypik', 'Arronax', 'CRBN', 'Facolos', 'Franklin Sports', 'Friday', 'Gearbox', 'Kamito', 'Luzz', 'Selkirk', 'Six Zero', 'SlamOpus', 'Vole', 'Wika', 'Zocker']
/** Price updates moving pricePhp by less than this are skipped (same rule as the CSV import). */
export const MIN_PRICE_CHANGE_PHP = 100
/** A scraped price more than this far from the stored one is treated as a wrong variant/sale and ignored. */
export const MAX_PRICE_RATIO = 0.5
const SLOTS = 23 // hours 1..23; hour 0 is idle

export type RefreshState = Record<string, { hash: string; checkedAt: string }>
export type PaddleUpdate = Partial<Pick<PaddleInput, 'originalPrice' | 'exchangeRateToPhp' | 'pricePhp' | 'specs'>>
export type RefreshDeps = {
  /** Exchange rate to PHP per currency (PHP = 1). Missing currencies are skipped. */
  rates: Record<string, number>
  fetchPage: (url: string) => Promise<string | null>
  refineSpecs: (paddle: Paddle, pageText: string) => Promise<string | null>
  state: RefreshState
  /** Cap on AI calls per run (Workers subrequest limit); the rest are refined on a later run. */
  maxAi: number
  now: Date
}
export type RefreshResult = { updates: Map<string, PaddleUpdate>; state: RefreshState; log: string[] }

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const manilaHour = (date: Date) => (date.getUTCHours() + 8) % 24

/** Brands refreshed at this Manila hour. Brands missing from REFRESH_ORDER follow it alphabetically. */
export function brandsForHour(brands: string[], hour: number): string[] {
  if (hour === 0) return []
  const known = new Set(brands)
  const ordered = [...REFRESH_ORDER.filter(b => known.has(b)), ...[...known].filter(b => !REFRESH_ORDER.includes(b)).sort()]
  return ordered.filter((_, i) => i % SLOTS === hour - 1)
}

/** Product pages only: a bare homepage has no single price or spec sheet. */
export const isProductPage = (url: string) => { try { return !['', '/'].includes(new URL(url).pathname) } catch { return false } }

type Money = { amount: number; currency: string }
const toMoney = (price: unknown, currency: unknown): Money | null => {
  const amount = Number(typeof price === 'string' ? price.replace(/,/g, '') : price)
  return Number.isFinite(amount) && amount > 0 && typeof currency === 'string' && /^[A-Z]{3}$/i.test(currency) ? { amount, currency: currency.toUpperCase() } : null
}
function* nodes(value: unknown): Generator<Record<string, unknown>> {
  if (Array.isArray(value)) for (const v of value) yield* nodes(v)
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>
    yield o
    if (o['@graph']) yield* nodes(o['@graph'])
  }
}
const isProduct = (o: Record<string, unknown>) => [o['@type']].flat().some(t => t === 'Product' || t === 'ProductGroup')

/** Price from JSON-LD Product offers (lowest offer), else product:price / og:price meta tags. */
export function extractPrice(html: string): Money | null {
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown
    try { data = JSON.parse(m[1].trim()) } catch { continue }
    for (const node of nodes(data)) {
      if (!isProduct(node)) continue
      const offers = [...nodes(node.offers ?? (node.hasVariant ? [node.hasVariant].flat().map(v => (v as Record<string, unknown>)?.offers) : []))]
      const prices = offers.map(o => toMoney(o.price ?? o.lowPrice, o.priceCurrency)).filter((p): p is Money => !!p)
      if (prices.length) return prices.reduce((a, b) => b.currency === a.currency && b.amount < a.amount ? b : a)
    }
  }
  const meta = (name: string) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']`, 'i'))?.[1]
    ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, 'i'))?.[1]
  return toMoney(meta('product:price:amount') ?? meta('og:price:amount'), meta('product:price:currency') ?? meta('og:price:currency'))
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }
/** Visible text of a page, capped so the AI prompt stays around 3k tokens. */
export function pageText(html: string, max = 12_000): string {
  return html
    .replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#?\w+);/g, (all, e: string) => ENTITIES[e.toLowerCase()] ?? all)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/** Clean an AI reply into one "Key: value; Key: value" line, or null when it does not look like specs. */
export function cleanSpecs(reply: string | null | undefined): string | null {
  if (!reply) return null
  const line = reply.split('\n').map(l => l.trim()).find(Boolean)?.replace(/^(specs|specifications)\s*:\s*/i, '').replace(/^["'`]+|["'`]+$/g, '').trim()
  return line && line.length >= 10 && line.length <= 300 && line.includes(':') ? line : null
}

/** Refresh price, exchange rate and specs for the given paddles. Returns only fields that change. */
export async function refreshPaddles(paddles: Paddle[], deps: RefreshDeps): Promise<RefreshResult> {
  const updates = new Map<string, PaddleUpdate>()
  const state: RefreshState = { ...deps.state }
  const log: string[] = []
  let aiCalls = 0
  for (const paddle of paddles) {
    const update: PaddleUpdate = {}
    const notes: string[] = []
    let originalPrice = paddle.originalPrice
    let text: string | null = null
    if (isProductPage(paddle.sourceUrl)) {
      const html = await deps.fetchPage(paddle.sourceUrl).catch(() => null)
      if (!html) notes.push('page fetch failed')
      else {
        const price = extractPrice(html)
        if (!price) notes.push('no price on page')
        else if (price.currency !== paddle.currency) notes.push(`page price is ${price.currency}, catalog is ${paddle.currency}`)
        else if (paddle.originalPrice > 0 && Math.abs(price.amount - paddle.originalPrice) / paddle.originalPrice > MAX_PRICE_RATIO) notes.push(`price ${price.amount} too far from ${paddle.originalPrice}`)
        else originalPrice = price.amount
        text = pageText(html)
      }
    } else notes.push('no product page (rate only)')

    const rate = deps.rates[paddle.currency]
    if (!rate) notes.push(`no rate for ${paddle.currency}`)
    else {
      const pricePhp = round2(originalPrice * rate)
      const diff = round2(pricePhp - paddle.pricePhp)
      if (Math.abs(diff) >= MIN_PRICE_CHANGE_PHP) {
        if (originalPrice !== paddle.originalPrice) update.originalPrice = originalPrice
        if (rate !== paddle.exchangeRateToPhp) update.exchangeRateToPhp = rate
        update.pricePhp = pricePhp
      } else if (diff !== 0) notes.push(`price change under ₱${MIN_PRICE_CHANGE_PHP} (${diff > 0 ? '+' : ''}${diff})`)
    }

    if (text) {
      const hash = await sha256(text)
      if (state[paddle.id]?.hash !== hash) {
        if (aiCalls >= deps.maxAi) notes.push('specs deferred (AI cap)')
        else {
          aiCalls++
          const specs = cleanSpecs(await deps.refineSpecs(paddle, text).catch(() => null))
          if (specs && specs !== paddle.specs) update.specs = specs
          if (specs) state[paddle.id] = { hash, checkedAt: deps.now.toISOString() }
          else notes.push('AI specs rejected')
        }
      }
    }
    if (Object.keys(update).length) updates.set(paddle.id, update)
    log.push(`${paddle.id}: ${Object.keys(update).length ? `updated ${Object.keys(update).join(', ')}` : 'unchanged'}${notes.length ? ` (${notes.join('; ')})` : ''}`)
  }
  return { updates, state, log }
}

/** Apply updates by id onto a (possibly newer) catalog; paddles deleted meanwhile are ignored. */
export const applyUpdates = (paddles: Paddle[], updates: Map<string, PaddleUpdate>): Paddle[] =>
  paddles.map(p => updates.has(p.id) ? { ...p, ...updates.get(p.id) } : p)
