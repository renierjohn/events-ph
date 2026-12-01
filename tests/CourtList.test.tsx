// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import CourtList, { PAGE_SIZE } from '../src/pages/CourtList.tsx'
import type { CourtIndexItem } from '../src/types/court.ts'

const courts: CourtIndexItem[] = Array.from({ length: 95 }, (_, i) => ({
  slug: `c${i}`, name: `Court ${String(i).padStart(2, '0')}`, city: i < 50 ? 'Taguig' : 'Cebu City', province: '',
  rating: 4, reviews: 10, coordinates: { lat: 14, lng: 121 }, thumbnail: null, address: null,
}))

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(courts), { headers: { 'content-type': 'application/json' } })))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const cards = () => document.querySelectorAll('.card').length
const renderList = () => render(<MemoryRouter initialEntries={['/courts']}><CourtList /></MemoryRouter>)

test('empty results offer a reset that restores courts', async () => {
  renderList()
  await screen.findByText('Showing 40 of 95 courts')
  fireEvent.change(screen.getByLabelText('Search courts'), { target: { value: 'no-such-court' } })
  expect(screen.getByText('No courts found')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(cards()).toBe(40)
  expect(screen.getByRole('status').textContent).toContain('Showing 40 of 95 courts')
})

test('court sorting changes the visible order', async () => {
  renderList()
  await screen.findByText('Showing 40 of 95 courts')
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'name-desc' } })
  expect(document.querySelector('.card-title')?.textContent).toBe('Court 94')
})

test('shows 40, Load More adds 40 more, then hides', async () => {
  expect(PAGE_SIZE).toBe(40)
  renderList()
  await screen.findByText('Showing 40 of 95 courts')
  expect(cards()).toBe(40)
  fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
  expect(cards()).toBe(80)
  expect(screen.getByText('Showing 80 of 95 courts')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
  expect(cards()).toBe(95)
  expect(screen.queryByRole('button', { name: 'Load More' })).toBeNull()
  expect(screen.getByText('95 courts')).toBeTruthy()
})

test('changing the search or city starts again at 40', async () => {
  renderList()
  await screen.findByText('Showing 40 of 95 courts')
  fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
  expect(cards()).toBe(80)
  fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Taguig' } })
  expect(cards()).toBe(40)
  expect(screen.getByText('Showing 40 of 50 courts')).toBeTruthy()
  // Words match in any order: "court" + "0" → Court 00–09 plus 10, 20, 30, 40.
  fireEvent.change(screen.getByLabelText('Search courts'), { target: { value: 'Court 0' } })
  expect(cards()).toBe(14)
  expect(screen.queryByRole('button', { name: 'Load More' })).toBeNull()
})

test('offers "Did you mean" from misspell.json and fuzzy matching, and applies it on click', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('misspell') ? [{ misspelling: 'cebu city proper', correction: 'Cebu City' }] : courts))))
  renderList()
  await screen.findByText('Showing 40 of 95 courts')
  const search = screen.getByLabelText('Search courts')
  fireEvent.change(search, { target: { value: 'tagiug' } })
  fireEvent.click(await screen.findByRole('button', { name: 'Taguig' }))
  expect((search as HTMLInputElement).value).toBe('Taguig')
  expect(screen.getByText('Showing 40 of 50 courts')).toBeTruthy()
  fireEvent.change(search, { target: { value: 'cebu city proper' } })
  expect(await screen.findByRole('button', { name: 'Cebu City' })).toBeTruthy()
  expect(screen.getByText('45 courts', { selector: '.did-you-mean .muted' })).toBeTruthy()
  fireEvent.change(search, { target: { value: 'Taguig' } })
  expect(screen.queryByText(/Did you mean/)).toBeNull()
})

test('defaults to most reviewed, then highest rated', async () => {
  const mixed: CourtIndexItem[] = [
    { ...courts[0], slug: 'a', name: 'A few reviews', rating: 5, reviews: 2 },
    { ...courts[0], slug: 'b', name: 'B many reviews, 4.2', rating: 4.2, reviews: 80 },
    { ...courts[0], slug: 'c', name: 'C many reviews, 4.8', rating: 4.8, reviews: 80 },
    { ...courts[0], slug: 'd', name: 'D no reviews', rating: null, reviews: null },
  ]
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(mixed), { headers: { 'content-type': 'application/json' } })))
  renderList()
  await screen.findByText('4 courts')
  expect([...document.querySelectorAll('.card-title')].map(t => t.textContent)).toEqual(['C many reviews, 4.8', 'B many reviews, 4.2', 'A few reviews', 'D no reviews'])
  expect((screen.getByLabelText('Sort by') as HTMLSelectElement).value).toBe('popular')
  expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
})

test('"Nearby Place" filters to courts within 5 km, nearest first, with distance badges', async () => {
  const spread: CourtIndexItem[] = [
    { ...courts[0], slug: 'far', name: 'Far court', coordinates: { lat: 14.1, lng: 121 } },
    { ...courts[0], slug: 'mid', name: 'Mid court', coordinates: { lat: 14.02, lng: 121 } },
    { ...courts[0], slug: 'near', name: 'Near court', coordinates: { lat: 14.001, lng: 121 } },
  ]
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(spread), { headers: { 'content-type': 'application/json' } })))
  vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: 14, longitude: 121 } } as GeolocationPosition) } })
  renderList()
  await screen.findByText('3 courts')
  fireEvent.click(screen.getByRole('button', { name: 'Nearby Place' }))
  expect([...document.querySelectorAll('.card-title')].map(t => t.textContent)).toEqual(['Near court', 'Mid court'])
  expect([...document.querySelectorAll('.card-dist')].map(t => t.textContent)).toEqual(['111 m away', '2.2 km away'])
  fireEvent.click(screen.getByRole('button', { name: 'Nearby Place' }))
  expect(cards()).toBe(3)
  expect(document.querySelector('.card-dist')).toBeNull()
})

test('mobile filter toggle starts collapsed, expands, and counts active filters', async () => {
  renderList()
  await screen.findByText('Showing 40 of 95 courts')
  const toggle = screen.getByRole('button', { name: /^Filters/ })
  const panel = document.getElementById('court-filters')!
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(panel.hasAttribute('data-open')).toBe(false)
  fireEvent.click(toggle)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(panel.hasAttribute('data-open')).toBe(true)
  fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Taguig' } })
  expect(toggle.textContent).toContain('Filters (1)')
})

test('fan-out search shows detected intents, relaxes empty filters and offers location for "near me"', async () => {
  renderList()
  await screen.findByText('Showing 40 of 95 courts')
  // Fixture courts have no hours, so "open now" would empty the list: it is dropped and reported.
  fireEvent.change(screen.getByLabelText('Search courts'), { target: { value: 'best courts in taguig open now near me' } })
  expect(screen.getByText(/Searching for: Highest rated · Near you/).textContent).toContain('No matches for open now')
  expect(screen.getByText('Showing 40 of 50 courts')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Use my location' })).toBeTruthy()
})

test('"Try" chips suggest sub-queries that work and apply them on click', async () => {
  renderList()
  await screen.findByText('Showing 40 of 95 courts')
  fireEvent.change(screen.getByLabelText('Search courts'), { target: { value: 'taguig' } })
  const chip = screen.getByRole('button', { name: /best courts in taguig/ })
  expect(chip.textContent).toContain('50')
  fireEvent.click(chip)
  expect((screen.getByLabelText('Search courts') as HTMLInputElement).value).toBe('best courts in taguig')
})
