/**
 * Paddle search with the same fan-out idea as courts: one typed query is split into
 * - spec terms ("soft", "hard", "foam", "carbon", "16mm", "elongated", "beginner"…) → paddle facet filters,
 * - price intents ("cheap", "premium", "under 5k"),
 * - "popular"/"best" (no popularity data, so: all matching paddles),
 * - generic words ("paddles", "pickleball") that are dropped,
 * and whatever is left must appear in brand/model/specs.
 */
import type { Paddle } from '../types/paddle.ts'
import { fold } from './text.ts'
import { FACETS, indexPaddles, matches, type FacetKey, type FacetSelection } from './paddleFacets.ts'

export type PaddleQuery = {
  text: string
  sort: 'price-asc' | 'price-desc' | null
  maxPrice: number | null
  selection: FacetSelection
  labels: string[]
  scope: 'paddles' | 'courts' | null
}

type Term = { words: string[]; facet: FacetKey; value: string; label: string }

/** Spec words people type → facet values computed from paddle specs (see paddleFacets.ts). Longer words first. */
export const PADDLE_TERMS: Term[] = [
  { words: ['soft', 'plush', 'cushioned', 'cushion', 'quiet'], facet: 'feel', value: 'Soft / foam', label: 'Soft feel' },
  { words: ['hard', 'stiff', 'crisp', 'firm', 'poppy'], facet: 'core', value: 'Polymer honeycomb', label: 'Hard / crisp (honeycomb core)' },
  { words: ['foam core', 'foam', 'eva'], facet: 'core', value: 'Foam', label: 'Foam core' },
  { words: ['honeycomb', 'polymer', 'polypropylene'], facet: 'core', value: 'Polymer honeycomb', label: 'Honeycomb core' },
  { words: ['powerful', 'power'], facet: 'feel', value: 'Power', label: 'Power' },
  { words: ['control'], facet: 'feel', value: 'Control', label: 'Control' },
  { words: ['spin', 'grippy', 'textured'], facet: 'feel', value: 'Spin', label: 'Spin' },
  { words: ['forgiving', 'big sweet spot', 'sweet spot'], facet: 'feel', value: 'Forgiving', label: 'Forgiving' },
  { words: ['carbon fiber', 'carbon fibre', 'carbon', 't700'], facet: 'face', value: 'Carbon fiber', label: 'Carbon face' },
  { words: ['kevlar'], facet: 'face', value: 'Kevlar', label: 'Kevlar face' },
  { words: ['fiberglass', 'fibreglass', 'glass'], facet: 'face', value: 'Fiberglass', label: 'Fiberglass face' },
  { words: ['wooden', 'wood'], facet: 'face', value: 'Wood', label: 'Wood' },
  { words: ['composite'], facet: 'face', value: 'Composite', label: 'Composite face' },
  { words: ['16mm', '16 mm', 'thick'], facet: 'thickness', value: '16mm', label: '16mm core' },
  { words: ['15mm', '15 mm'], facet: 'thickness', value: '15mm', label: '15mm core' },
  { words: ['14mm', '14 mm', 'thin'], facet: 'thickness', value: '14mm', label: '14mm core' },
  { words: ['13mm', '13 mm', '12mm', '12 mm'], facet: 'thickness', value: '12–13mm', label: '12–13mm core' },
  { words: ['elongated', 'long'], facet: 'shape', value: 'Elongated', label: 'Elongated' },
  { words: ['widebody', 'wide body', 'wide'], facet: 'shape', value: 'Widebody', label: 'Widebody' },
  { words: ['hybrid'], facet: 'shape', value: 'Hybrid', label: 'Hybrid shape' },
  { words: ['lightweight', 'light'], facet: 'weight', value: 'Lightweight (< 7.8 oz)', label: 'Lightweight' },
  { words: ['midweight', 'mid weight'], facet: 'weight', value: 'Midweight (7.8–8.2 oz)', label: 'Midweight' },
  { words: ['heavyweight', 'heavy'], facet: 'weight', value: 'Heavy (> 8.2 oz)', label: 'Heavy' },
  { words: ['beginners', 'beginner', 'starter', 'newbie', 'recreational'], facet: 'level', value: 'Beginner / recreational', label: 'Beginner' },
  // Not "pro": it is part of many model names ("Perseus Pro IV").
  { words: ['tournament', 'advanced'], facet: 'level', value: 'Pro / tournament', label: 'Pro / tournament' },
]

const CHEAP = ['cheapest', 'cheap', 'budget', 'affordable', 'murang', 'mura', 'low cost', 'entry level']
const PREMIUM = ['most expensive', 'expensive', 'premium', 'high end']
const POPULAR = ['most popular', 'popular', 'top rated', 'best', 'top', 'recommended', 'good']
const FILLER = new Set(['paddle', 'paddles', 'pickleball', 'pickle', 'for', 'the', 'a', 'an', 'in', 'of', 'with', 'and', 'php', 'price', 'prices', 'core', 'face', 'feel', 'sa', 'ng', 'mga'])
const PRICE = /\b(?:under|below|less than|max|up to|within|budget of)\s*(?:php|p|₱)?\s*(\d+(?:\.\d+)?)\s*(k)?\b/
// Price facet buckets (paddleFacets.ts) a ceiling covers exactly, so "See all" can carry it to /paddles.
const PRICE_BUCKETS: Record<number, string[]> = {
  5000: ['Under ₱5,000'],
  10000: ['Under ₱5,000', '₱5,000–9,999'],
  15000: ['Under ₱5,000', '₱5,000–9,999', '₱10,000–14,999'],
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const phraseRe = (p: string) => new RegExp(`(?<=\\s)${escape(p)}(?=\\s)`)
const take = (rest: { s: string }, phrases: string[]) => {
  for (const p of phrases) {
    const re = phraseRe(p)
    if (re.test(rest.s)) { rest.s = rest.s.replace(re, ' '); return true }
  }
  return false
}

export function parsePaddleQuery(q: string): PaddleQuery {
  const query: PaddleQuery = { text: '', sort: null, maxPrice: null, selection: {}, labels: [], scope: null }
  const rest = { s: ` ${fold(q).replace(/₱/g, ' php ').replace(/,(?=\d{3})/g, '').replace(/\s+/g, ' ')} ` }
  const price = PRICE.exec(rest.s)
  if (price) {
    query.maxPrice = Number(price[1]) * (price[2] ? 1000 : 1)
    query.labels.push(`Under ₱${query.maxPrice.toLocaleString('en-PH')}`)
    rest.s = rest.s.replace(price[0], ' ')
  }
  if (take(rest, CHEAP)) { query.sort = 'price-asc'; query.labels.push('Lowest price first') }
  else if (take(rest, PREMIUM)) { query.sort = 'price-desc'; query.labels.push('Highest price first') }
  // Spec terms before "popular"/"top" so "top" isn't eaten from inside a phrase; each facet value at most once.
  let specs = 0
  for (const term of PADDLE_TERMS) {
    if (!take(rest, term.words)) continue
    const list = (query.selection[term.facet] ??= [])
    if (!list.includes(term.value)) { list.push(term.value); query.labels.push(term.label) }
    specs++
  }
  if (take(rest, POPULAR)) query.labels.push('Popular')
  const words = rest.s.trim().split(/\s+/).filter(Boolean)
  if (words.some(w => w === 'court' || w === 'courts')) query.scope = 'courts'
  else if (specs || words.some(w => w === 'paddle' || w === 'paddles')) query.scope = 'paddles'
  const kept = words.filter(w => !FILLER.has(w))
  // "pickleball" alone still searches; only drop filler when something else is left or an intent was found.
  query.text = (kept.length || query.labels.length || query.scope === 'paddles' ? kept : words).join(' ')
  return query
}

export function searchPaddles(paddles: Paddle[], q: string): { results: Paddle[]; query: PaddleQuery } {
  const query = parsePaddleQuery(q)
  if (query.scope === 'courts') return { results: [], query }
  let results = indexPaddles(paddles).filter(e => matches(e, query.text, query.selection)).map(e => e.paddle)
  if (query.maxPrice != null) results = results.filter(p => p.pricePhp <= query.maxPrice!)
  if (query.sort === 'price-asc') results = [...results].sort((a, b) => a.pricePhp - b.pricePhp)
  if (query.sort === 'price-desc') results = [...results].sort((a, b) => b.pricePhp - a.pricePhp)
  return { results, query }
}

/** The /paddles URL showing the same paddles: keywords, facet filters, price buckets and sort. */
export function paddleListHref(query: PaddleQuery): string {
  const params = new URLSearchParams()
  if (query.text) params.set('q', query.text)
  for (const { key } of FACETS) for (const v of query.selection[key] ?? []) params.append(key, v)
  if (query.maxPrice != null) for (const v of PRICE_BUCKETS[query.maxPrice] ?? []) params.append('price', v)
  if (query.sort) params.set('sort', query.sort)
  return `/paddles${params.size ? `?${params}` : ''}`
}

export type PaddleSearchSuggestion = { q: string; label: string; count: number }

/**
 * Autosuggest for spec searches, so people learn they can search by feel/material/size:
 * "so" → "soft paddles", "16mm fo" → "16mm foam paddles", "soft" → "soft paddles" (with counts).
 */
export function suggestPaddleSearches(paddles: Paddle[], q: string, limit = 3): PaddleSearchSuggestion[] {
  const typed = fold(q).replace(/\s+/g, ' ')
  if (!typed || !paddles.length) return []
  const words = typed.split(' ')
  const last = words[words.length - 1]
  const before = words.slice(0, -1).join(' ')
  const out: PaddleSearchSuggestion[] = []
  const seen = new Set<string>()
  const add = (query: string) => {
    if (seen.has(query) || out.length >= limit) return
    seen.add(query)
    const { results, query: parsed } = searchPaddles(paddles, query)
    // Only spec searches the data can answer; a term that matched nothing in the query isn't suggested.
    if (results.length && Object.keys(parsed.selection).length && parsed.scope === 'paddles') out.push({ q: query, label: parsed.labels.join(' · '), count: results.length })
  }
  const withPaddles = (s: string) => (/\bpaddles?\b/.test(s) ? s : `${s} paddles`)
  // The typed text already has a spec term ("soft", "carbon 16mm"): offer it as a paddle search.
  const parsed = parsePaddleQuery(typed)
  // Skip it while the last word is still half-typed ("16mm fi"): that word is left over as plain text.
  const lastUnread = parsed.text.split(' ').includes(last)
  if (Object.keys(parsed.selection).length && parsed.scope === 'paddles' && !lastUnread) add(withPaddles(typed))
  // Complete the last word into spec terms ("so" → soft, "fo" → foam). Single words only, 2+ letters.
  if (last.length >= 2 && !/\bpaddles?\b/.test(last)) {
    for (const term of PADDLE_TERMS) {
      const word = term.words.find(w => !w.includes(' ') && w.startsWith(last) && w !== last)
      if (word) add(withPaddles(before ? `${before} ${word}` : word))
    }
  }
  return out
}

/** "Selkirk" + "Selkirk OMNI Paddle" → "Selkirk OMNI Paddle"; otherwise brand + model. */
export const paddleTitle = (p: Pick<Paddle, 'brand' | 'model'>) => (fold(p.model).startsWith(fold(p.brand)) ? p.model : `${p.brand} ${p.model}`)
