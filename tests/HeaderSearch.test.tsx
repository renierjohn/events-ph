// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { HeaderSearch } from '../src/components/HeaderSearch.tsx'

const courts = [
  { slug: 'baseline', name: 'Baseline Pickleball Club', city: 'Taguig', province: 'Metro Manila', rating: 4.5, reviews: 10, coordinates: { lat: 14, lng: 121 }, thumbnail: null, address: null },
  { slug: 'cebu', name: 'Cebu Smash', city: 'Cebu City', province: 'Cebu', rating: 4, reviews: 3, coordinates: { lat: 10, lng: 123 }, thumbnail: null, address: null },
]
const paddles = [{ id: 'omni', brand: 'Selkirk', model: 'OMNI', originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, pricePhp: 1, specs: '', productReference: '', sourceUrl: '' }]

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname + l.search}</p> }
const renderAt = (url: string) => {
  vi.stubGlobal('fetch', vi.fn(async (input: string) => new Response(JSON.stringify(input.includes('courts') ? courts : paddles))))
  render(<MemoryRouter initialEntries={[url]}><Routes><Route path="*" element={<><HeaderSearch /><Where /></>} /></Routes></MemoryRouter>)
}

test('courts page: autocompletes courts and opens the chosen court', async () => {
  renderAt('/courts')
  const input = screen.getByRole('combobox', { name: 'Search courts' })
  await waitFor(() => { fireEvent.change(input, { target: { value: 'cebu' } }); expect(screen.getAllByRole('option')).toHaveLength(1) })
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.getByTestId('where').textContent).toBe('/courts/cebu')
})

test('Enter without a suggestion opens the search results page', () => {
  renderAt('/courts/baseline')
  const input = screen.getByRole('combobox', { name: 'Search courts' })
  fireEvent.change(input, { target: { value: 'taguig' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.getByTestId('where').textContent).toBe('/search?q=taguig')
})

test('paddles page: suggests paddles and courts, and submits to the paddle list', async () => {
  renderAt('/paddles')
  const input = screen.getByRole('combobox', { name: 'Search paddles and courts' })
  await waitFor(() => { fireEvent.change(input, { target: { value: 'o' } }); expect(screen.getAllByRole('option').length).toBeGreaterThan(1) })
  expect(screen.getByRole('option', { name: /OMNI/ }).getAttribute('data-group')).toBe('Paddles')
  expect(screen.getByRole('option', { name: /Baseline/ }).getAttribute('data-group')).toBe('Courts')
  fireEvent.click(screen.getByRole('option', { name: /Baseline/ }))
  expect(screen.getByTestId('where').textContent).toBe('/courts/baseline')
})

test('paddles page: submitting also opens the search results page', () => {
  renderAt('/paddles')
  const input = screen.getByRole('combobox', { name: 'Search paddles and courts' })
  fireEvent.change(input, { target: { value: 'omni' } })
  fireEvent.submit(input.closest('form')!)
  expect(screen.getByTestId('where').textContent).toBe('/search?q=omni')
})

test('courts page: suggests sub-queries above courts and opens the search', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([...courts, { ...courts[0], slug: 'b2', name: 'Taguig Two' }]))))
  render(<MemoryRouter initialEntries={['/courts']}><Routes><Route path="*" element={<><HeaderSearch /><Where /></>} /></Routes></MemoryRouter>)
  const input = screen.getByRole('combobox', { name: 'Search courts' })
  await waitFor(() => { fireEvent.change(input, { target: { value: 'taguig' } }); expect(screen.getAllByRole('option').length).toBeGreaterThan(2) })
  const option = screen.getByRole('option', { name: /best courts in taguig/ })
  expect(option.getAttribute('data-group')).toBe('Searches')
  expect(option.textContent).toContain('Highest rated · 2 courts')
  // First court after the searches starts the Courts group ("Taguig Two" ranks first: its name starts with the query).
  expect(screen.getByRole('option', { name: /Taguig Two/ }).getAttribute('data-group')).toBe('Courts')
  fireEvent.click(option)
  expect(screen.getByTestId('where').textContent).toBe('/search?q=best%20courts%20in%20taguig')
})

test('no matches: a single "Search for" row opens the results page', async () => {
  renderAt('/courts')
  const input = screen.getByRole('combobox', { name: 'Search courts' })
  await waitFor(() => { fireEvent.change(input, { target: { value: 'popular paddles' } }); expect(screen.getAllByRole('option')).toHaveLength(1) })
  const option = screen.getByRole('option')
  expect(option.textContent).toContain('Search for “popular paddles”')
  expect(option.textContent).toContain('See all results')
  fireEvent.keyDown(input, { key: 'ArrowDown' })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.getByTestId('where').textContent).toBe('/search?q=popular%20paddles')
})

test('the "Search for" row only shows when nothing else matches', async () => {
  renderAt('/courts')
  const input = screen.getByRole('combobox', { name: 'Search courts' })
  await waitFor(() => { fireEvent.change(input, { target: { value: 'cebu' } }); expect(screen.getAllByRole('option')).toHaveLength(1) })
  expect(screen.getByRole('option').textContent).toContain('Cebu Smash')
})

test('spec words suggest paddle searches ("so" → soft paddles) that open the results page', async () => {
  const soft = [{ ...paddles[0], id: 'soft', model: 'Cloud', specs: '16mm | PureFoam core' }]
  vi.stubGlobal('fetch', vi.fn(async (input: string) => new Response(JSON.stringify(input.includes('courts') ? courts : soft))))
  render(<MemoryRouter initialEntries={['/courts']}><Routes><Route path="*" element={<><HeaderSearch /><Where /></>} /></Routes></MemoryRouter>)
  const input = screen.getByRole('combobox', { name: 'Search courts' })
  await waitFor(() => { fireEvent.change(input, { target: { value: 'so' } }); expect(screen.getByRole('option', { name: /soft paddles/ })).toBeTruthy() })
  const option = screen.getByRole('option', { name: /soft paddles/ })
  expect(option.textContent).toContain('Soft feel · 1 paddle')
  fireEvent.click(option)
  expect(screen.getByTestId('where').textContent).toBe('/search?q=soft%20paddles')
})
