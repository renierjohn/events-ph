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
