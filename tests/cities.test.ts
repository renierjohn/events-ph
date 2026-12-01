import { describe, expect, test } from 'vitest'
import { cityFacts, cityFaq, cleanCityName, courtLocality, groupCities, hoursLine, relatedCities } from '../src/data/cities.ts'
import type { CourtIndexItem } from '../src/types/court.ts'

const week = (v: string) => Object.fromEntries(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(d => [d, v]))
const court = (slug: string, city: string, province: string, extra: Partial<CourtIndexItem> = {}): CourtIndexItem => ({
  slug, name: `Court ${slug}`, city, province, rating: 4, reviews: 10, coordinates: { lat: 10, lng: 123 }, thumbnail: null, address: null, ...extra,
})

describe('courtLocality', () => {
  test('uses the city when it is a real city', () => expect(courtLocality(court('a', 'Tanjay City', 'Negros Oriental'))).toBe('Tanjay'))
  test('province or region as city → town from the address', () => {
    expect(courtLocality(court('a', 'Bohol', 'Bohol', { address: 'Palic, Maribojoc, 6336 Bohol' }))).toBe('Maribojoc')
    expect(courtLocality(court('a', 'Metro Manila', 'Metro Manila', { address: '362 San Rafael St, Mandaluyong City, Metro Manila' }))).toBe('Mandaluyong')
    expect(courtLocality(court('a', 'Metro Manila', 'Metro Manila', { address: '2492 Pasong Tirad, Makati City, 1204 Metro Manila' }))).toBe('Makati')
  })
  test('plus codes and streets are not towns', () => {
    expect(courtLocality(court('a', 'Bohol', 'Bohol', { address: 'PVR8+4VP, Bohol' }))).toBe('Bohol')
  })
  test('name cleanup', () => {
    expect(cleanCityName('iloilo')).toBe('Iloilo')
    expect(cleanCityName('Lapu Lapu City')).toBe('Lapu-Lapu')
    expect(cleanCityName('Quezon City')).toBe('Quezon City')
  })
})

describe('groupCities', () => {
  const items = [
    court('a', 'Tanjay City', 'Negros Oriental', { rating: 4.9, reviews: 50, hours: week('6 PM to 12 AM') }),
    court('b', 'Tanjay', 'Negros Oriental', { rating: 4.1, hours: week('Open 24 hours') }),
    court('c', 'Tanjay', 'Negros Oriental', { rating: null, hours: week('6 AM to 6 PM') }),
    court('d', 'Dumaguete', 'Negros Oriental'), court('e', 'Dumaguete', 'Negros Oriental'),
    court('f', 'Lonely Town', 'Cebu'),
    court('g', 'Metro Manila', 'Metro Manila'), court('h', 'Metro Manila', 'Metro Manila'),
  ]
  const cities = groupCities(items)
  test('merges spellings, needs 2+ courts, skips regions, biggest first', () => {
    expect(cities.map(c => `${c.slug}:${c.courts.length}`)).toEqual(['tanjay:3', 'dumaguete:2'])
  })
  test('facts and FAQ', () => {
    const facts = cityFacts(cities[0])
    expect(facts).toMatchObject({ count: 3, withHours: 3, averageRating: 4.5 })
    expect(facts.late.map(c => c.slug).sort()).toEqual(['a', 'b'])
    expect(facts.allDay.map(c => c.slug)).toEqual(['b'])
    const faq = cityFaq(cities[0], facts).map(f => f.q)
    expect(faq).toEqual([
      'How many pickleball courts are in Tanjay?',
      'What is the best pickleball court in Tanjay?',
      'Are there pickleball courts open late at night in Tanjay?',
      'Is there a 24-hour pickleball court in Tanjay?',
      'Where can I buy a pickleball paddle for playing in Tanjay?',
    ])
    expect(cityFaq(cities[0], facts)[1].a).toBe('The highest rated on Google Maps: Court a (4.9, 50 reviews) and Court b (4.1, 10 reviews).')
  })
  test('related cities: same province first', () => expect(relatedCities(cities[0], cities).map(c => c.slug)).toEqual(['dumaguete']))
})

test('highest rated weighs review counts', () => {
  const few = court('few', 'Cebu', 'Cebu', { rating: 5, reviews: 2 })
  const many = court('many', 'Cebu', 'Cebu', { rating: 4.8, reviews: 50 })
  expect(cityFacts(groupCities([few, many])[0]).rated.map(c => c.slug)).toEqual(['many', 'few'])
})

test('hoursLine', () => {
  expect(hoursLine(week('Open 24 hours'))).toBe('Open 24 hours')
  expect(hoursLine(week('7 AM to 11 PM'))).toBe('Daily 7 AM to 11 PM')
  expect(hoursLine({ ...week('7 AM to 9 PM'), Friday: '7 AM to 12 AM' })).toBe('Hours vary, open until midnight')
  expect(hoursLine(null)).toBeNull()
})
