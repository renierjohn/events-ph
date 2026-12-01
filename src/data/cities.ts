/**
 * City pages (/courts/city/<slug>): courts grouped by city or town, with the facts AI search sub-queries ask for
 * (how many courts, highest rated, open late, open 24 hours). React-free: used by the SPA page and the build.
 */
import type { CourtIndexItem } from '../types/court.ts'
import { closesLate, open24, parseRanges } from './hours.ts'
import { fold } from './text.ts'

/** Cities need at least this many courts for a page; smaller towns would be thin pages. */
export const CITY_MIN_COURTS = 2

export type City = { slug: string; name: string; province: string; courts: CourtIndexItem[] }
export type CityFacts = {
  count: number
  rated: CourtIndexItem[]
  late: CourtIndexItem[]
  allDay: CourtIndexItem[]
  withHours: number
  averageRating: number | null
}

const PRIOR_RATING = 4
const PRIOR_REVIEWS = 10
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export const citySlug = (name: string) => fold(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
export const cityPath = (slug: string) => `/courts/city/${slug}`

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase())

/** "Tanjay City" → "Tanjay", "City of Cebu" → "Cebu", "iloilo" → "Iloilo", "Lapu Lapu" → "Lapu-Lapu". */
export function cleanCityName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ')
  // "Quezon" alone is a province; keep "Quezon City".
  const name = /^quezon city$/i.test(trimmed) ? trimmed : trimmed.replace(/^city of\s+/i, '').replace(/\s+city$/i, '')
  return titleCase(name).replace(/\bLapu[\s-]Lapu\b/i, 'Lapu-Lapu')
}

/** Regions and generic words that are not a city or town. */
const REGIONS = new Set(['metro manila', 'kalakhang maynila', 'ncr', 'national capital region', 'philippines', 'village', 'subdivision'])

/** A plausible town name: letters only (no plus codes, postal codes or street numbers), at most 3 words. */
const isPlaceName = (s: string) => /^\p{L}[\p{L} .'-]*$/u.test(s) && s.split(/\s+/).length <= 3 && !/\b(st|street|rd|road|ave|avenue|purok|sitio|brgy|barangay)\b\.?/i.test(s)

/**
 * The city or town a court is in. Scraped `city` is sometimes the province ("Bohol") or region ("Metro Manila");
 * then the town is the address part just before the province ("…, Maribojoc, 6336 Bohol" → "Maribojoc").
 */
export function courtLocality(c: Pick<CourtIndexItem, 'city' | 'province' | 'address'>): string {
  const city = c.city.trim()
  const vague = !city || fold(city) === fold(c.province) || REGIONS.has(fold(city))
  if (vague && c.address) {
    const parts = c.address.split(',').map(p => p.trim().replace(/^\d{4}\s+/, '')).filter(Boolean)
    if (parts.length > 1) {
      const last = parts[parts.length - 1]
      const tail = fold(last) === fold(c.province) || fold(last).includes(fold(c.province)) || /^\d+$/.test(last) ? parts.slice(0, -1) : parts
      const town = tail[tail.length - 1]
      if (town && isPlaceName(town) && fold(town) !== fold(c.province) && !REGIONS.has(fold(town))) return cleanCityName(town)
    }
  }
  return cleanCityName(city || c.province)
}

/** Courts grouped by locality, biggest first; only cities with CITY_MIN_COURTS or more. */
export function groupCities(items: CourtIndexItem[]): City[] {
  const map = new Map<string, City>()
  for (const c of items) {
    const name = courtLocality(c)
    const slug = citySlug(name)
    // A region ("Metro Manila") is not a city page; those courts stay on /courts.
    if (!slug || REGIONS.has(fold(name))) continue
    const city = map.get(slug) ?? { slug, name, province: c.province, courts: [] }
    city.courts.push(c)
    map.set(slug, city)
  }
  const popularity = (x: CourtIndexItem) => (x.rating ?? 0) * Math.log10((x.reviews ?? 9) + 1)
  return [...map.values()]
    .filter(c => c.courts.length >= CITY_MIN_COURTS)
    .map(c => ({ ...c, courts: [...c.courts].sort((a, b) => popularity(b) - popularity(a) || a.name.localeCompare(b.name)) }))
    .sort((a, b) => b.courts.length - a.courts.length || a.name.localeCompare(b.name))
}

export function cityFacts(city: City): CityFacts {
  // Review-weighted (Bayesian) rating: a 5.0 from 2 reviews shouldn't outrank a 4.8 from 50.
  const score = (c: CourtIndexItem) => ((c.rating ?? 0) * (c.reviews ?? 0) + PRIOR_RATING * PRIOR_REVIEWS) / ((c.reviews ?? 0) + PRIOR_REVIEWS)
  const rated = city.courts.filter(c => c.rating != null).sort((a, b) => score(b) - score(a) || (b.reviews ?? 0) - (a.reviews ?? 0))
  const ratings = rated.map(c => c.rating!)
  return {
    count: city.courts.length,
    rated,
    late: city.courts.filter(c => closesLate(c.hours)),
    allDay: city.courts.filter(c => open24(c.hours)),
    withHours: city.courts.filter(c => c.hours).length,
    averageRating: ratings.length ? Math.round((ratings.reduce((s, r) => s + r, 0) / ratings.length) * 10) / 10 : null,
  }
}

const clock = (minutes: number) => {
  const m = minutes % (24 * 60)
  const h = Math.floor(m / 60)
  const min = m % 60
  if (h === 0 && !min) return 'midnight'
  return `${h % 12 || 12}${min ? `:${String(min).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`
}

/** One line for a court's hours: "Open 24 hours", "Daily 7 AM to 11 PM", or "Hours vary, open until 11 PM". */
export function hoursLine(hours: CourtIndexItem['hours']): string | null {
  if (!hours) return null
  if (open24(hours) && DAYS.every(d => /24 hours/i.test(hours[d] ?? ''))) return 'Open 24 hours'
  const values = DAYS.map(d => hours[d]).filter(Boolean)
  if (!values.length) return null
  if (values.length === 7 && values.every(v => v === values[0])) return /closed/i.test(values[0]!) ? 'Closed' : `Daily ${values[0]}`
  const latest = Math.max(...values.flatMap(v => parseRanges(v!).map(([, close]) => close)), -1)
  return latest > 0 ? `Hours vary, open until ${clock(latest)}` : 'Hours vary'
}

const list = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

/** FAQ answering the questions people (and AI search fan-out) ask about a city. Only questions with data. */
export function cityFaq(city: City, facts = cityFacts(city)): { q: string; a: string }[] {
  const n = facts.count
  const out = [{ q: `How many pickleball courts are in ${city.name}?`, a: `Events PH lists ${n} pickleball court${n === 1 ? '' : 's'} in ${city.name}${city.province && city.province !== city.name ? `, ${city.province}` : ''}.` }]
  const top = facts.rated.slice(0, 3)
  if (top.length) out.push({ q: `What is the best pickleball court in ${city.name}?`, a: `The highest rated on Google Maps: ${list(top.map(c => `${c.name} (${c.rating!.toFixed(1)}${c.reviews != null ? `, ${c.reviews.toLocaleString('en-US')} reviews` : ''})`))}.` })
  if (facts.withHours) {
    out.push(facts.late.length
      ? { q: `Are there pickleball courts open late at night in ${city.name}?`, a: `Yes. ${facts.late.length} court${facts.late.length === 1 ? '' : 's'} stay open until 10 PM or later on at least one day, including ${list(facts.late.slice(0, 3).map(c => c.name))}.` }
      : { q: `Are there pickleball courts open late at night in ${city.name}?`, a: `None of the courts with listed hours in ${city.name} stay open past 10 PM. Check each court's page for its hours.` })
    if (facts.allDay.length) out.push({ q: `Is there a 24-hour pickleball court in ${city.name}?`, a: `Yes: ${list(facts.allDay.slice(0, 3).map(c => c.name))}.` })
  }
  out.push({ q: `Where can I buy a pickleball paddle for playing in ${city.name}?`, a: 'Compare paddle prices in PHP, specs and feel (soft, power, control) on the Events PH paddles page.' })
  return out
}

/** Other cities in the same province, then the biggest elsewhere. */
export function relatedCities(city: City, all: City[], n = 8): City[] {
  const others = all.filter(c => c.slug !== city.slug)
  return [...others.filter(c => c.province === city.province), ...others.filter(c => c.province !== city.province)].slice(0, n)
}
