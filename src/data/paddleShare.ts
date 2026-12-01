import type { Paddle } from '../types/paddle.ts'
import { FACETS, indexPaddles, matches, type FacetSelection, type IndexedPaddle } from './paddleFacets.ts'
import { paddleImageSrc } from './paddleImage.ts'

// React-free: shared by the paddles page and the worker (which rewrites share tags for crawlers).

export const PADDLE_SITE_NAME = 'Events PH'
export const PADDLES_DEFAULT_IMAGE = '/images/paddles-banner.png'
export const SORTS = { relevance: 'Brand: A–Z', 'price-asc': 'Price: low to high', 'price-desc': 'Price: high to low', name: 'Model: A–Z' } as const
export type Sort = keyof typeof SORTS
/** Sort used when the URL has none; kept out of share links. */
export const DEFAULT_SORT: Sort = 'price-desc'

const BY: Record<Sort, (a: IndexedPaddle, b: IndexedPaddle) => number> = {
  relevance: (a, b) => a.paddle.brand.localeCompare(b.paddle.brand),
  'price-asc': (a, b) => a.paddle.pricePhp - b.paddle.pricePhp,
  'price-desc': (a, b) => b.paddle.pricePhp - a.paddle.pricePhp,
  name: (a, b) => a.paddle.model.localeCompare(b.paddle.model),
}

export const parseSort = (params: URLSearchParams): Sort => {
  const s = params.get('sort') ?? ''
  return s in SORTS ? (s as Sort) : DEFAULT_SORT
}
export const parseSelection = (params: URLSearchParams): FacetSelection =>
  Object.fromEntries(FACETS.map(({ key }) => [key, params.getAll(key)])) as FacetSelection

export function filterPaddles(entries: IndexedPaddle[], q: string, selection: FacetSelection, sort: Sort): IndexedPaddle[] {
  return entries.filter(entry => matches(entry, q, selection)).sort(BY[sort])
}

/** Only the params that change the results; keeps share links stable and short. */
export function paddleShareQuery(params: URLSearchParams): string {
  const out = new URLSearchParams()
  const q = params.get('q')?.trim()
  if (q) out.set('q', q)
  for (const { key } of FACETS) for (const v of params.getAll(key)) if (v) out.append(key, v)
  const sort = parseSort(params)
  if (sort !== DEFAULT_SORT) out.set('sort', sort)
  return out.toString()
}

export type PaddleShareMeta = { title: string; description: string; image: string; imageAlt: string; query: string; count: number }

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 })

/** Share title/description/image for a filtered paddles URL; null when nothing is filtered (the default page tags apply). */
export function paddleShareMeta(results: IndexedPaddle[], params: URLSearchParams): PaddleShareMeta | null {
  const query = paddleShareQuery(params)
  const q = params.get('q')?.trim() ?? ''
  const selection = parseSelection(params)
  const values = FACETS.flatMap(({ key }) => selection[key] ?? [])
  if (!q && !values.length) return null
  const terms = [...(q ? [`“${q}”`] : []), ...values]
  const label = terms.join(', ')
  const count = results.length
  const title = `${count} Pickleball Paddle${count === 1 ? '' : 's'}: ${label} | ${PADDLE_SITE_NAME}`
  const prices = results.map(r => r.paddle.pricePhp).filter(p => p > 0)
  const [low, high] = [Math.min(...prices), Math.max(...prices)]
  const range = !prices.length ? '' : low === high ? ` Estimated price ${peso.format(low)}.` : ` Estimated prices ${peso.format(low)}–${peso.format(high)}.`
  const top = results.slice(0, 3).map(r => r.paddle.model.replace(/\s*\(.*\)$/, '')).join(', ')
  const full = count
    ? `Compare ${count} pickleball paddle${count === 1 ? '' : 's'} in the Philippines matching ${label}.${range}${top ? ` Including ${top}.` : ''}`
    : `No pickleball paddles match ${label} yet. Browse every paddle sold in the Philippines by brand, thickness, shape and weight.`
  const description = full.length > 300 ? `${full.slice(0, 297).trimEnd()}…` : full
  // Preview image: the first result, falling back to the first result that has an image, then the page banner.
  const pick = results[0] && paddleImageSrc(results[0].paddle) ? results[0] : results.find(r => paddleImageSrc(r.paddle))
  const image = (pick && paddleImageSrc(pick.paddle)) || PADDLES_DEFAULT_IMAGE
  const imageAlt = !pick ? 'Pickleball paddles' : pick.paddle.model.toLowerCase().startsWith(pick.paddle.brand.toLowerCase()) ? pick.paddle.model : `${pick.paddle.brand} ${pick.paddle.model}`
  return { title, description, image, imageAlt, query, count }
}

/** Convenience for callers holding the raw catalog (the worker). */
export function paddleShareMetaFor(paddles: Paddle[], params: URLSearchParams): PaddleShareMeta | null {
  const results = filterPaddles(indexPaddles(paddles), params.get('q') ?? '', parseSelection(params), parseSort(params))
  return paddleShareMeta(results, params)
}
