import { describe, expect, test } from 'vitest'
import { parseCourtQuery, searchCourts, suggestSubqueries, withCorrectedText } from '../src/data/courtQuery.ts'
import type { CourtIndexItem } from '../src/types/court.ts'

const week = (v: string) => Object.fromEntries(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(d => [d, v]))
const court = (slug: string, name: string, city: string, extra: Partial<CourtIndexItem> = {}): CourtIndexItem => ({
  slug, name, city, province: 'Negros Oriental', rating: 4, reviews: 10, coordinates: { lat: 9.3, lng: 123.3 }, thumbnail: null, address: null, ...extra,
})

const items = [
  court('day', 'Sunrise Pickleball', 'Dumaguete', { hours: week('6 AM to 6 PM'), rating: 4.9, reviews: 5 }),
  court('late', 'Night Owl Courts', 'Dumaguete', { hours: week('2 PM to 12 AM'), rating: 4.2, reviews: 300 }),
  court('allday', 'Always Open Club', 'Dumaguete', { hours: week('Open 24 hours'), rating: 3.5, reviews: 20 }),
  court('nohours', 'Mystery Court', 'Dumaguete'),
  court('cebu', 'Cebu Smash', 'Cebu City', { province: 'Cebu', hours: week('7 AM to 11 PM') }),
]
// Monday 8 PM.
const at8pm = { day: 1, minute: 20 * 60 }
const slugs = (q: string, now = at8pm, city = '') => searchCourts(items, { q, city, now }).results.map(c => c.slug)

describe('parseCourtQuery', () => {
  test('pulls intents out and keeps the place words', () => {
    const p = parseCourtQuery('best pickleball courts in Dumaguete open now')
    expect(p.text).toBe('dumaguete')
    expect(p.openNow).toBe(true)
    expect(p.sort).toBe('rating')
  })
  test('tonight, late, 24 hours, near me', () => {
    expect(parseCourtQuery('courts open tonight').tonight).toBe(true)
    expect(parseCourtQuery('late night pickleball cebu')).toMatchObject({ openLate: true, text: 'cebu' })
    expect(parseCourtQuery('24/7 court').open24).toBe(true)
    expect(parseCourtQuery('pickleball near me')).toMatchObject({ near: true, text: '' })
  })
  test('a plain name is left alone', () => {
    const p = parseCourtQuery('Night Owl Courts')
    expect(p.text).toBe('night owl')
    expect(p.labels).toEqual([])
  })
  test('generic words alone are not dropped to nothing when they are the whole query', () => {
    expect(parseCourtQuery('pickleball').text).toBe('pickleball')
  })
})

describe('searchCourts fan-out', () => {
  test('filler words no longer block matches', () => {
    expect(slugs('pickleball courts in cebu')).toEqual(['cebu'])
  })
  test('open now uses hours at the given Manila time', () => {
    expect(slugs('dumaguete open now').sort()).toEqual(['allday', 'late'])
  })
  test('open late and 24 hours', () => {
    expect(slugs('late night dumaguete').sort()).toEqual(['allday', 'late'])
    expect(slugs('24 hours')).toEqual(['allday'])
  })
  test('tonight means open at 8 PM today', () => {
    expect(slugs('open tonight dumaguete', { day: 1, minute: 9 * 60 }).sort()).toEqual(['allday', 'late'])
  })
  test('best sorts by rating, popular by reviews', () => {
    expect(slugs('best dumaguete')[0]).toBe('day')
    expect(slugs('popular dumaguete')[0]).toBe('late')
  })
  test('explicit sort wins over the query intent', () => {
    expect(searchCourts(items, { q: 'best dumaguete', city: '', now: at8pm, sort: 'name' }).results[0].slug).toBe('allday')
  })
  test('a court whose name contains the whole query comes first', () => {
    expect(slugs('night owl courts')[0]).toBe('late')
  })
  test('filters that leave nothing are relaxed and reported', () => {
    const r = searchCourts(items, { q: 'cebu 24 hours', city: '', now: at8pm })
    expect(r.results.map(c => c.slug)).toEqual(['cebu'])
    expect(r.relaxed).toEqual(['Open 24 hours'])
  })
  test('city filter still applies', () => {
    expect(slugs('open now', at8pm, 'Cebu City')).toEqual(['cebu'])
  })
  test('empty query returns everything, popular first', () => {
    expect(slugs('')).toHaveLength(5)
  })
})

describe('withCorrectedText', () => {
  const fix = (q: string, fixed: string) => withCorrectedText(q, parseCourtQuery(q), fixed)
  test('replaces only the place words, keeps intents and casing elsewhere', () => {
    expect(fix('Best courts in Dumagete open now', 'Dumaguete')).toBe('Best courts in Dumaguete open now')
  })
  test('accented input still maps back', () => {
    expect(fix('Parañake open now', 'Parañaque')).toBe('Parañaque open now')
  })
  test('falls back to fixed words + intent phrases when the words are split by filler', () => {
    expect(fix('cebu pickleball citty open now', 'cebu city')).toBe('cebu city open now')
  })
})

describe('suggestSubqueries', () => {
  const qs = (q: string) => suggestSubqueries(items, q, at8pm).map(s => `${s.q} (${s.count})`)
  test('refines a place with intents that return courts and narrow the list', () => {
    expect(qs('Dumaguete')).toEqual(['Dumaguete open now (2)', 'best courts in Dumaguete (4)', 'Dumaguete open late (2)'])
  })
  test('completes a half-typed intent', () => {
    expect(qs('dumaguete op')).toEqual(['dumaguete open now (2)', 'dumaguete open late (2)', 'dumaguete open tonight (2)'])
    expect(qs('dumaguete open n')).toEqual(['dumaguete open now (2)'])
  })
  test('does not offer intents already in the query', () => {
    expect(qs('dumaguete open now').some(s => s.includes('open now open now'))).toBe(false)
    expect(qs('dumaguete open now')[0]).toBe('best courts in dumaguete open now (2)')
  })
  test('nothing for an empty query, a no-match query, or one that would swallow the words', () => {
    expect(qs('')).toEqual([])
    expect(qs('zzzz')).toEqual([])
    expect(qs('pickleball')).toEqual([])
  })
  test('no completion without place words, no refinements for a court name', () => {
    expect(qs('be')).toEqual([])
    expect(qs('night owl')).toEqual([])
  })
  test('a city found only in the address counts as a place', () => {
    const metro = [court('m1', 'Spot One', 'Metro Manila', { province: 'Metro Manila', address: '2492 Pasong Tirad, Makati City, 1204 Metro Manila' }), court('m2', 'Spot Two', 'Metro Manila', { province: 'Metro Manila', address: '1 Ayala Ave, Makati City, Metro Manila' })]
    expect(suggestSubqueries([...metro, ...items], 'spot', at8pm)).toEqual([])
    // City field says "Metro Manila"; "Makati City" in the address still makes "makati" a place.
    const named = [court('m3', 'Makati Hub', 'Metro Manila', { province: 'Metro Manila', address: 'X St, Makati City, Metro Manila' }), court('m4', 'Makati Smash', 'Metro Manila', { province: 'Metro Manila', address: 'Y St, Makati City, Metro Manila' })]
    expect(suggestSubqueries(named, 'makati', at8pm).map(x => x.q)).toEqual(['best courts in makati', 'most reviewed courts in makati'])
  })
  test('no sort suggestion for a single court; no filter that matches nothing', () => {
    expect(qs('cebu')).toEqual([])
  })
})
