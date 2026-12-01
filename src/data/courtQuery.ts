/**
 * Court search with query fan-out, no LLM: one typed query is split into intents (open now, tonight, open late,
 * 24 hours, best, popular, near me) plus leftover place/name words. Each part runs as its own pass over the
 * court index, the passes are intersected, filters that empty the list are dropped (and reported), then ranked.
 */
import type { CourtIndexItem } from '../types/court.ts'
import { filterCourts } from './courtFilter.ts'
import { closesLate, isOpenAt, open24, type Clock } from './hours.ts'
import { fold } from './text.ts'

export type CourtSort = 'popular' | 'rating' | 'name' | 'name-desc'

export type CourtQuery = {
  /** Folded words left for name/city/province matching. */
  text: string
  openNow: boolean
  tonight: boolean
  openLate: boolean
  open24: boolean
  near: boolean
  sort: CourtSort | null
  /** Human labels for the intents found, in query order. */
  labels: string[]
  /** The intent phrases as typed (folded), in query order. */
  phrases: string[]
}

type Flag = 'openNow' | 'tonight' | 'openLate' | 'open24' | 'near'
type Intent = { phrases: string[]; label: string } & ({ flag: Flag } | { sort: CourtSort })

// Longer phrases first so "open late" wins over "late".
const INTENTS: Intent[] = [
  { phrases: ['open now', 'now open', 'open today', 'bukas ngayon'], flag: 'openNow', label: 'Open now' },
  { phrases: ['open tonight', 'tonight', 'mamayang gabi'], flag: 'tonight', label: 'Open tonight' },
  { phrases: ['open 24 hours', '24 hours', '24 hrs', '24hrs', '24/7', '24 7', 'all night'], flag: 'open24', label: 'Open 24 hours' },
  { phrases: ['open late', 'late night', 'at night', 'night time', 'evening', 'gabi', 'late'], flag: 'openLate', label: 'Open until 10 PM or later' },
  { phrases: ['near me', 'nearby', 'near here', 'malapit'], flag: 'near', label: 'Near you' },
  { phrases: ['top rated', 'highest rated', 'best rated', 'best', 'top'], sort: 'rating', label: 'Highest rated' },
  { phrases: ['most reviewed', 'most popular', 'popular'], sort: 'popular', label: 'Most reviewed' },
]

// Words that describe every court; matching on them only hides courts named differently.
const FILLER = new Set(['pickleball', 'pickle', 'court', 'courts', 'in', 'at', 'the', 'a', 'an', 'near', 'for', 'to', 'play', 'where', 'place', 'places', 'venue', 'venues', 'open', 'with', 'sa', 'ng', 'mga'])

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function parseCourtQuery(q: string): CourtQuery {
  const query: CourtQuery = { text: '', openNow: false, tonight: false, openLate: false, open24: false, near: false, sort: null, labels: [], phrases: [] }
  let rest = ` ${fold(q).replace(/\s+/g, ' ')} `
  const found: { at: number; label: string; phrase: string }[] = []
  for (const intent of INTENTS) {
    for (const phrase of intent.phrases) {
      const re = new RegExp(`(?<=\\s)${escape(phrase)}(?=\\s)`)
      const m = re.exec(rest)
      if (!m) continue
      if ('flag' in intent) query[intent.flag] = true
      else query.sort ??= intent.sort
      found.push({ at: m.index, label: intent.label, phrase })
      rest = rest.replace(re, ' ')
      break
    }
  }
  found.sort((a, b) => a.at - b.at)
  query.labels = found.map(f => f.label)
  query.phrases = found.map(f => f.phrase)
  const words = rest.trim().split(/\s+/).filter(Boolean)
  const kept = words.filter(w => !FILLER.has(w))
  // "pickleball" alone is a real search (all courts with it in the name); only strip filler around other words or intents.
  query.text = (kept.length || found.length ? kept : words).join(' ')
  return query
}

/** Swap the place/name words of `q` for a spelling fix, keeping the user's intent words ("open now"). */
export function withCorrectedText(q: string, query: CourtQuery, fixed: string): string {
  const pattern = query.text.split(' ').map(escape).join('\\s+')
  const folded = fold(q)
  const m = pattern && new RegExp(pattern).exec(folded)
  // fold() keeps string length for Latin text, so a match in the folded query maps onto the original.
  if (m && folded.length === q.trim().toLowerCase().length) return q.trim().slice(0, m.index) + fixed + q.trim().slice(m.index + m[0].length)
  return [fixed, ...query.phrases].join(' ')
}

export type CourtSearch = { q: string; city: string; now: Clock; sort?: CourtSort | null }
export type CourtSearchResult = { results: CourtIndexItem[]; query: CourtQuery; relaxed: string[] }

const SORTS: Record<CourtSort, (a: CourtIndexItem, b: CourtIndexItem) => number> = {
  popular: (a, b) => (b.reviews ?? 0) - (a.reviews ?? 0) || (b.rating ?? -1) - (a.rating ?? -1) || a.name.localeCompare(b.name),
  rating: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (b.reviews ?? 0) - (a.reviews ?? 0) || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name),
  'name-desc': (a, b) => b.name.localeCompare(a.name),
}

export function searchCourts(items: CourtIndexItem[], { q, city, now, sort }: CourtSearch): CourtSearchResult {
  const query = parseCourtQuery(q)
  // Pass 1: place/name words (+ the exact city dropdown).
  const matched = filterCourts(items, query.text, city)
  // Passes 2..n: one per hours intent. Applied in order; a pass that empties the list is skipped and reported.
  const passes: { label: string; keep: (c: CourtIndexItem) => boolean }[] = []
  if (query.openNow) passes.push({ label: 'Open now', keep: c => isOpenAt(c.hours, now) })
  if (query.tonight) passes.push({ label: 'Open tonight', keep: c => isOpenAt(c.hours, { day: now.day, minute: 20 * 60 }) })
  if (query.open24) passes.push({ label: 'Open 24 hours', keep: c => open24(c.hours) })
  if (query.openLate) passes.push({ label: 'Open until 10 PM or later', keep: c => closesLate(c.hours) })
  let results = matched
  const relaxed: string[] = []
  for (const pass of passes) {
    const next = results.filter(pass.keep)
    if (next.length) results = next
    else relaxed.push(pass.label)
  }
  // Rank: explicit sort, else the query's sort intent, else most reviewed. A name containing the whole typed text leads.
  const order = SORTS[sort ?? query.sort ?? 'popular']
  const phrase = fold(q.trim())
  const exact = (c: CourtIndexItem) => (phrase && fold(c.name).includes(phrase) ? 0 : 1)
  results = [...results].sort((a, b) => exact(a) - exact(b) || order(a, b))
  return { results, query, relaxed }
}

/**
 * Whether `text` names a city or province: the city/province fields, or the last two address parts
 * (Metro Manila courts store city "Metro Manila", so "Makati City" is only in the address). Whole words from the start.
 */
function isPlace(items: CourtIndexItem[], text: string): boolean {
  return items.some(c => [c.city, c.province, ...(c.address ?? '').split(',').slice(-2)].some(part => {
    const place = fold(part.replace(/^\s*\d+\s*/, ''))
    return place === text || place.startsWith(`${text} `)
  }))
}

export type SubquerySuggestion = { q: string; label: string; count: number }

// What each intent adds to a query when suggested. Sorts read better in front ("best courts in Cebu").
const SUGGEST: { label: string; phrase: string; build: (rest: string) => string }[] = [
  { label: 'Open now', phrase: 'open now', build: r => `${r} open now` },
  { label: 'Highest rated', phrase: 'best', build: r => `best courts in ${r}` },
  { label: 'Open until 10 PM or later', phrase: 'open late', build: r => `${r} open late` },
  { label: 'Open tonight', phrase: 'open tonight', build: r => `${r} open tonight` },
  { label: 'Open 24 hours', phrase: 'open 24 hours', build: r => `${r} open 24 hours` },
  { label: 'Most reviewed', phrase: 'most reviewed', build: r => `most reviewed courts in ${r}` },
]

/**
 * Autosuggest for the fan-out search, so people learn which sub-queries work:
 * - completes a half-typed intent ("dumaguete op" → "dumaguete open now"),
 * - otherwise offers intents to add to a city/province ("dumaguete" → "dumaguete open now", "best courts in dumaguete").
 * Only suggestions that return courts (and, for filters, narrow the list) are offered, each with its count.
 */
export function suggestSubqueries(items: CourtIndexItem[], q: string, now: Clock, limit = 3): SubquerySuggestion[] {
  const typed = q.trim().replace(/\s+/g, ' ')
  if (!typed || !items.length) return []
  const run = (query: string) => searchCourts(items, { q: query, city: '', now })
  const out: SubquerySuggestion[] = []
  const seen = new Set([fold(typed)])
  const add = (query: string, label: string) => {
    const key = fold(query)
    if (seen.has(key)) return
    seen.add(key)
    const r = run(query)
    if (r.results.length && !r.relaxed.length) out.push({ q: query, label, count: r.results.length })
  }

  // 1. Completion: the last 1–3 words are the start of an intent phrase.
  const words = typed.split(' ')
  for (let k = Math.min(3, words.length); k >= 1 && !out.length; k--) {
    const partial = fold(words.slice(-k).join(' '))
    if (partial.length < 2) continue
    const rest = words.slice(0, -k).join(' ')
    // "be" alone would complete to "best" = every court; only complete after place/name words.
    if (!rest) continue
    for (const s of SUGGEST) {
      if (s.phrase.startsWith(partial) && s.phrase !== partial) add(rest ? `${rest} ${s.phrase}` : s.phrase, s.label)
    }
  }
  if (out.length) return out.slice(0, limit)

  // 2. Refinement: add an intent the query doesn't have yet, keeping its place/name words unchanged.
  const parsed = parseCourtQuery(typed)
  if (!parsed.text) return []
  // Intents fit place searches ("cebu open now"), not court names ("best courts in The Pickle Spot").
  if (!isPlace(items, parsed.text)) return []
  const base = run(typed).results.length
  if (!base) return []
  for (const s of SUGGEST) {
    if (out.length >= limit) break
    if (parsed.labels.includes(s.label)) continue
    const isSort = s.label === 'Highest rated' || s.label === 'Most reviewed'
    if (isSort && (base < 2 || parsed.sort)) continue
    const query = s.build(typed)
    // Skip when the intent would swallow the user's words (e.g. "pickle" → "best pickle" = every court).
    if (parseCourtQuery(query).text !== parsed.text) continue
    const before = out.length
    add(query, s.label)
    // A filter that keeps every court tells the user nothing.
    if (!isSort && out.length > before && out[out.length - 1].count >= base) out.pop()
  }
  return out
}
