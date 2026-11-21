import { describe, expect, test } from 'vitest'
import { courtsWithin, distanceLabel } from '../src/data/courts.ts'
import type { CourtIndexItem } from '../src/types/court.ts'
import { makeCourt } from './fixtures/court.ts'

const at = (slug: string, lat: number, lng: number, city = 'Taguig'): CourtIndexItem => ({
  slug, name: slug, city, province: '', rating: null, reviews: null, thumbnail: null, address: null, coordinates: { lat, lng },
})

describe('courtsWithin', () => {
  const c = makeCourt({ slug: 'here', coordinates: { lat: 14.55, lng: 121.05 } })
  const all = [
    at('here', 14.55, 121.05),
    at('near', 14.56, 121.05), // ~1.1 km
    at('edge', 14.594, 121.05), // ~4.9 km
    at('far', 14.60, 121.05), // ~5.6 km
    at('other-city', 14.551, 121.051, 'Pasig'), // close, different city: still included
  ]
  test('within radius, nearest first, excludes itself, any city', () => {
    const r = courtsWithin(c, all, 5)
    expect(r.map((x) => x.court.slug)).toEqual(['other-city', 'near', 'edge'])
    expect(r[1].km).toBeGreaterThan(1)
    expect(r[1].km).toBeLessThan(1.2)
  })
})

describe('distanceLabel', () => {
  test('metres under 1 km, one decimal above', () => {
    expect(distanceLabel(0.023)).toBe('23 m away')
    expect(distanceLabel(0.6981)).toBe('698 m away')
    expect(distanceLabel(3.84)).toBe('3.8 km away')
    expect(distanceLabel(12.04)).toBe('12 km away')
  })
})
