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

test('courts page: Enter without a suggestion searches the court list', () => {
  renderAt('/courts/baseline')
  const input = screen.getByRole('combobox', { name: 'Search courts' })
  fireEvent.change(input, { target: { value: 'taguig' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.getByTestId('where').textContent).toBe('/courts?q=taguig')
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

test('paddles page: submitting searches the paddle list', () => {
  renderAt('/paddles')
  const input = screen.getByRole('combobox', { name: 'Search paddles and courts' })
  fireEvent.change(input, { target: { value: 'omni' } })
  fireEvent.submit(input.closest('form')!)
  expect(screen.getByTestId('where').textContent).toBe('/paddles?q=omni')
})
