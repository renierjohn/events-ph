import { describe, expect, test } from 'vitest'
import { browserChannel, refreshCourt } from '../scripts/lib/refresh.ts'
import { makeCourt } from './fixtures/court.ts'

const OLD = 'aaaaaaaaaa.webp'
const NEW = 'bbbbbbbbbb.webp'

describe('refreshCourt', () => {
  const old = makeCourt({
    slug: 'bgc-hub',
    city: 'Taguig (edited)',
    province: 'Metro Manila',
    rating: 4.1,
    reviews: null,
    hours: { Saturday: '7 AM–4 AM' },
    images: [{ file: OLD, src: `/courts/bgc-hub/${OLD}`, source: 'x' }],
    r2: { complete: true, files: { [OLD]: { key: `courts/bgc-hub/${OLD}`, bytes: 5 } } },
  })
  const scraped = {
    placeId: 'ChIJbgc',
    name: 'BGC Pickleball Hub',
    category: 'Pickleball court',
    rating: 4.6,
    reviews: 128,
    address: '5th Ave, Taguig',
    phone: '0917 000 0000',
    website: 'https://facebook.com/bgchub',
    plusCode: 'G3VQ+58',
    hours: { Monday: '6 AM–10 PM', Saturday: '6 AM–10 PM' },
    coordinates: { lat: 14.55, lng: 121.05 },
    mapsUrl: 'https://www.google.com/maps/place/?q=place_id:ChIJbgc',
  }
  const images = [{ file: NEW, src: `/courts/bgc-hub/${NEW}`, source: 'y' }]
  const c = refreshCourt(old, scraped, images, '2026-11-21T10:00:00Z')

  test('keeps slug and the place the owner chose', () => {
    expect(c.slug).toBe('bgc-hub')
    expect(c.city).toBe('Taguig (edited)')
    expect(c.province).toBe('Metro Manila')
  })
  test('takes fresh Google data', () => {
    expect(c.reviews).toBe(128)
    expect(c.hours).toEqual({ Monday: '6 AM–10 PM', Saturday: '6 AM–10 PM' })
    expect(c.scrapedAt).toBe('2026-11-21T10:00:00Z')
  })
  test('swaps photos, unpublishes, queues old R2 photos for deletion', () => {
    expect(c.images).toEqual(images)
    expect(c.thumbnail).toBe(`/courts/bgc-hub/${NEW}`)
    expect(c.r2.complete).toBe(false)
    expect(c.r2.removed).toEqual([`courts/bgc-hub/${OLD}`])
    expect(c.r2.files).toEqual({})
  })
  test('keeps old photos when the refresh got none', () => {
    const k = refreshCourt(old, scraped, [], 'now')
    expect(k.images).toEqual(old.images)
    expect(k.r2.removed ?? []).toEqual([])
    expect(k.r2.files[OLD]).toBeTruthy()
  })
  test('a photo that is unchanged is not deleted from R2', () => {
    const same = refreshCourt(old, scraped, old.images, 'now')
    expect(same.r2.removed ?? []).toEqual([])
  })
})

describe('browserChannel', () => {
  test('uses installed Chrome when present', () => expect(browserChannel({ exists: () => true, env: {} })).toBe('chrome'))
  test('falls back to bundled Chromium', () => expect(browserChannel({ exists: () => false, env: {} })).toBeUndefined())
  test('SCRAPE_BROWSER=chromium forces bundled', () =>
    expect(browserChannel({ exists: () => true, env: { SCRAPE_BROWSER: 'chromium' } })).toBeUndefined())
})

describe('refreshCourt in limited view (signed out)', () => {
  const six = Array.from({ length: 6 }, (_, i) => ({ file: `${String(i).repeat(10)}.webp`, src: `/courts/bgc-hub/${i}`, source: '' }))
  const rich = makeCourt({ reviews: 128, phone: '0917', hours: { Monday: 'a', Tuesday: 'b' }, images: six })
  const thin = {
    placeId: 'ChIJbgc', name: 'BGC Pickleball Hub', category: null, rating: 4.7, reviews: null, address: 'Addr',
    phone: null, website: null, plusCode: null, hours: { Saturday: 'c' }, coordinates: { lat: 1, lng: 2 }, mapsUrl: 'm',
  }
  const one = [{ file: 'ffffffffff.webp', src: '/courts/bgc-hub/f', source: '' }]
  test('never makes a court poorer', () => {
    const c = refreshCourt(rich, thin, one, 'now', { limited: true })
    expect(c.reviews).toBe(128)
    expect(c.phone).toBe('0917')
    expect(c.hours).toEqual({ Monday: 'a', Tuesday: 'b' })
    expect(c.images).toHaveLength(6)
    expect(c.rating).toBe(4.7)
  })
  test('signed in: takes fresh data as is', () => {
    const c = refreshCourt(rich, thin, one, 'now', { limited: false })
    expect(c.reviews).toBeNull()
    expect(c.images).toHaveLength(1)
  })
})
