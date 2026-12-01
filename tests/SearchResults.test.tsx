// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import SearchResults from '../src/pages/SearchResults.tsx'
import type { CourtIndexItem } from '../src/types/court.ts'

const court = (i: number, city: string): CourtIndexItem => ({ slug: `${city.toLowerCase()}-${i}`, name: `${city} Court ${i}`, city, province: '', rating: 4, reviews: i, coordinates: { lat: 14, lng: 121 }, thumbnail: null, address: null })
const courts = [...Array.from({ length: 15 }, (_, i) => court(i, 'Cebu')), court(1, 'Taguig')]
const paddles = [
  { id: 'cebu-pro', brand: 'Cebu Paddles', model: 'Cebu Pro', originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, pricePhp: 4500, specs: '16mm', productReference: '', sourceUrl: '' },
  { id: 'omni', brand: 'Selkirk', model: 'OMNI', originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, pricePhp: 9000, specs: '', productReference: '', sourceUrl: '' },
]
const guides = [{ slug: 'cebu-guide', title: 'Where to play in Cebu', description: 'Courts and tips', category: 'Places', readMinutes: 3, updated: 'November 2026', publishedDate: '2026-11-01', updatedDate: '2026-11-01', sections: [{ id: 's', title: 'S', content: ['x'] }] }]

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (input: string) => new Response(JSON.stringify(input.includes('courts') ? courts : input.includes('paddle') ? paddles : input.includes('firelab') ? guides : []), { headers: { 'content-type': 'application/json' } })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const renderAt = (url: string) => render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/search" element={<SearchResults />} /></Routes></MemoryRouter>)

test('lists matching courts, paddles and guides, each linking to the specific page or full list', async () => {
  renderAt('/search?q=cebu')
  expect(await screen.findByText('15 courts, 1 paddle, 1 guide')).toBeTruthy()
  // Every result is the same row: image, linked title, description.
  const courtRows = within(screen.getByLabelText('Courts results')).getAllByRole('listitem')
  expect(courtRows).toHaveLength(12)
  expect(within(courtRows[0]).getByRole('heading').textContent).toBe('Cebu Court 14')
  expect(within(courtRows[0]).getByRole('link', { name: 'Cebu Court 14' }).getAttribute('href')).toBe('/courts/cebu-14')
  expect(courtRows[0].querySelector('.search-row-desc')?.textContent).toContain('★ 4.0 (14 reviews)')
  expect(screen.getByRole('link', { name: /See all 15 courts/ }).getAttribute('href')).toBe('/courts?q=cebu')
  const paddleRow = within(screen.getByLabelText('Paddles results')).getByRole('listitem')
  expect(within(paddleRow).getByRole('link', { name: 'Cebu Paddles Cebu Pro' }).getAttribute('href')).toBe('/paddles?q=Cebu%20Pro')
  expect(paddleRow.querySelector('.search-row-desc')?.textContent).toBe('₱4,500 est. · 16mm')
  const guideRow = within(screen.getByLabelText('FireLab guides results')).getByRole('listitem')
  expect(guideRow.querySelector('.search-row-desc')?.textContent).toBe('Places · 3 min read · Courts and tips')
  expect(screen.getByRole('link', { name: 'Where to play in Cebu' }).getAttribute('href')).toBe('/firelab/cebu-guide')
  expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, follow')
})

test('no results shows browse links', async () => {
  renderAt('/search?q=zzzz')
  expect(await screen.findByText('Nothing found for “zzzz”')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Browse all courts' }).getAttribute('href')).toBe('/courts')
})

test('empty query asks for a search', () => {
  renderAt('/search')
  expect(screen.getByText(/Type a court, city or paddle/)).toBeTruthy()
})

test('"popular paddles" lists paddles only, paddles first, with the intent shown', async () => {
  renderAt('/search?q=popular%20paddles')
  expect(await screen.findByText('0 courts, 2 paddles, 0 guides')).toBeTruthy()
  expect(screen.getByText(/Searching paddles for: Popular/)).toBeTruthy()
  expect(within(screen.getByLabelText('Paddles results')).getAllByRole('listitem')).toHaveLength(2)
  expect(screen.queryByLabelText('Courts results')).toBeNull()
})

test('spec search: "soft paddles" filters by feel and See-all keeps the filter', async () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ ...paddles[1], id: `s${i}`, model: `Cloud ${i}`, specs: '16mm | foam core' }))
  vi.stubGlobal('fetch', vi.fn(async (input: string) => new Response(JSON.stringify(input.includes('courts') ? courts : input.includes('paddle') ? [...paddles, ...many] : []), { headers: { 'content-type': 'application/json' } })))
  renderAt('/search?q=soft%20paddles')
  expect(await screen.findByText('0 courts, 10 paddles, 0 guides')).toBeTruthy()
  expect(screen.getByText(/Searching paddles for: Soft feel/)).toBeTruthy()
  expect(screen.getByRole('link', { name: /See all 10 paddles/ }).getAttribute('href')).toBe('/paddles?feel=Soft+%2F+foam')
})
