import { expect, test } from 'vitest'
import { guideSummaries, siteSearch } from '../src/data/siteSearch.ts'
import type { CourtIndexItem } from '../src/types/court.ts'
import type { Paddle } from '../src/types/paddle.ts'

const week = (v: string) => Object.fromEntries(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(d => [d, v]))
const court = (slug: string, name: string, city: string, hours?: string): CourtIndexItem => ({ slug, name, city, province: 'Cebu', rating: 4.5, reviews: 10, coordinates: { lat: 10, lng: 123 }, thumbnail: null, address: null, ...(hours ? { hours: week(hours) } : {}) })
const paddle = (id: string, model: string, specs: string): Paddle => ({ id, brand: 'Selkirk', model, originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, pricePhp: 5000, specs, productReference: '', sourceUrl: '' })
const base = {
  courts: [court('a', 'Cebu Smash', 'Cebu City', '7 AM to 11 PM'), court('b', 'Cebu Early', 'Cebu City', '6 AM to 9 AM')],
  paddles: [paddle('p1', 'Cloud', '16mm | foam core'), paddle('p2', 'Rock', '14mm | honeycomb')],
  guides: guideSummaries([{ slug: 'g', title: 'Playing in Cebu', description: 'Tips', category: 'Places' }, { bad: true }]),
  now: { day: 1, minute: 20 * 60 }, limit: 10, origin: 'https://events-ph.com',
}

test('court intents filter courts and return absolute links', () => {
  const r = siteSearch({ ...base, q: 'cebu open now' })
  expect(r.counts).toEqual({ courts: 1, paddles: 0, guides: 0 })
  expect(r.courts[0]).toMatchObject({ name: 'Cebu Smash', url: 'https://events-ph.com/courts/a', openNow: true })
  expect(r.understood.courts?.filters).toEqual(['Open now'])
  expect(r.links.allPaddles).toBeNull()
})

test('paddle spec words search paddles only, with a /paddles link that keeps the filters', () => {
  const r = siteSearch({ ...base, q: 'soft paddles' })
  expect(r.courts).toEqual([])
  expect(r.paddles.map(p => p.model)).toEqual(['Cloud'])
  expect(r.links.allPaddles).toBe('https://events-ph.com/paddles?feel=Soft+%2F+foam')
})

test('a place matches courts and guides together; limit caps each list', () => {
  const r = siteSearch({ ...base, q: 'cebu', limit: 1 })
  expect(r.counts).toEqual({ courts: 2, paddles: 0, guides: 1 })
  expect(r.courts).toHaveLength(1)
  expect(r.guides[0].url).toBe('https://events-ph.com/firelab/g')
})
