import { describe, expect, test } from 'vitest'
import type { CourtIndexItem } from '../src/types/court.ts'
import { filterCourts } from '../src/data/courts.ts'

const it = (slug: string, name: string, city: string, rating: number | null, reviews: number | null): CourtIndexItem => ({
  slug,
  name,
  city,
  rating,
  reviews,
  province: '',
  coordinates: { lat: 14, lng: 121 },
  thumbnail: null,
  address: null,
})

const items = [
  it('a', 'Parañaque Hub', 'Parañaque', 4.5, 10),
  it('b', 'BGC Courts', 'Taguig', 4.9, 100),
  it('c', 'No Rating Club', 'Taguig', null, null),
]

describe('filterCourts', () => {
  test('search ignores accents and case', () => {
    expect(filterCourts(items, 'PARANAQUE', '').map((x) => x.slug)).toEqual(['a'])
  })
  test('city filter is exact', () => {
    expect(filterCourts(items, '', 'Taguig').map((x) => x.slug)).toEqual(['b', 'c'])
  })
  test('sorted by rating weight, null rating last', () => {
    expect(filterCourts(items, '', '').map((x) => x.slug)).toEqual(['b', 'a', 'c'])
  })
})

import { directionsUrl, haversine, nearestCourts, websiteLabel } from '../src/data/courts.ts'
import { courtFaq } from '../src/data/courtFaq.ts'
import { makeCourt } from './fixtures/court.ts'

describe('court helpers', () => {
  test('websiteLabel', () => {
    expect(websiteLabel('https://www.facebook.com/x')).toBe('Facebook')
    expect(websiteLabel('https://fb.com/x')).toBe('Facebook')
    expect(websiteLabel('https://x.ph')).toBe('Website')
  })
  test('directionsUrl', () => {
    expect(directionsUrl(makeCourt())).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=14.55,121.05&destination_place_id=ChIJbgc',
    )
  })
  test('haversine Manila to Cebu', () => {
    const d = haversine({ lat: 14.5995, lng: 120.9842 }, { lat: 10.3157, lng: 123.8854 })
    expect(d).toBeGreaterThan(560)
    expect(d).toBeLessThan(575)
  })
  test('nearestCourts excludes self and other cities', () => {
    const c = makeCourt()
    const all = [
      it('bgc-hub', 'Self', 'Taguig', 4, 1),
      it('far', 'Far', 'Taguig', 4, 1),
      it('cebu', 'Cebu', 'Cebu City', 4, 1),
    ]
    expect(nearestCourts(c, all).map((x) => x.slug)).toEqual(['far'])
  })
  test('faq skips hours question when hours unknown', () => {
    const faq = courtFaq(makeCourt({ hours: null }))
    expect(faq.some((f) => /open/i.test(f.q))).toBe(false)
    expect(courtFaq(makeCourt()).some((f) => /open/i.test(f.q))).toBe(true)
  })
})

test('filterCourts search also matches the place', () => {
  expect(filterCourts(items, 'taguig', '').map((x) => x.slug)).toEqual(['b', 'c'])
})
