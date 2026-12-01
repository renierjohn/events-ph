// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, test } from 'vitest'
import { CourtSearch } from '../src/components/CourtSearch.tsx'
import { suggestCourts } from '../src/data/courts.ts'
import type { CourtIndexItem } from '../src/types/court.ts'
import type { Paddle } from '../src/types/paddle.ts'

const item = (slug: string, name: string, city: string, thumbnail: string | null = `/courts/${slug}/a.webp`): CourtIndexItem => ({
  slug, name, city, province: 'Metro Manila', rating: 4, reviews: 10, coordinates: { lat: 14, lng: 121 }, thumbnail, address: null,
})
const courts = [item('bgc-hub', 'BGC Pickleball Hub', 'Taguig'), item('junction', 'Pickleball Junction', 'Pasig'), item('cebu', 'Cebu Smash', 'Cebu City', null)]

afterEach(cleanup)

describe('suggestCourts', () => {
  test('matches name or place, accent-insensitive', () => {
    expect(suggestCourts(courts, 'pasig').map((x) => x.slug)).toEqual(['junction'])
    expect(suggestCourts(courts, 'PICKLE').map((x) => x.slug).sort()).toEqual(['bgc-hub', 'junction'])
  })
  test('empty query gives nothing; limit applies', () => {
    expect(suggestCourts(courts, '  ')).toEqual([])
    expect(suggestCourts(courts, 'a', 1)).toHaveLength(1)
  })
  test('name-prefix matches rank first', () => {
    expect(suggestCourts([item('a', 'Smash Taguig', 'Taguig'), item('b', 'Taguig Courts', 'Pasig')], 'taguig')[0].slug).toBe('b')
  })
})

function Where() {
  const l = useLocation()
  return <p data-testid="where">{l.pathname + l.search}</p>
}

const renderSearch = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="*" element={<><CourtSearch courts={courts} /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  )

describe('CourtSearch', () => {
  test('shows name, place and image for each suggestion', () => {
    renderSearch()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'pickle' } })
    const opts = screen.getAllByRole('option')
    expect(opts).toHaveLength(2)
    // "Pickleball Junction" starts with the query, so it ranks first.
    expect(opts[1].textContent).toContain('BGC Pickleball Hub')
    expect(opts[1].textContent).toContain('Taguig, Metro Manila')
    expect(opts[1].querySelector('img')?.getAttribute('src')).toBe('/courts/bgc-hub/a.webp')
  })
  test('arrow keys + Enter open the court', () => {
    renderSearch()
    const box = screen.getByRole('combobox')
    fireEvent.change(box, { target: { value: 'pickle' } })
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    expect(box.getAttribute('aria-activedescendant')).toBeTruthy()
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.getByTestId('where').textContent).toBe('/courts/bgc-hub')
  })
  test('Enter with no highlight opens the search results page; Escape closes', () => {
    renderSearch()
    const box = screen.getByRole('combobox')
    fireEvent.change(box, { target: { value: 'cebu' } })
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.getByTestId('where').textContent).toBe('/search?q=cebu')
  })
  test('no matches offers a "Search for" row that opens the results page', () => {
    renderSearch()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zzzz' } })
    const option = screen.getByRole('option')
    expect(option.textContent).toContain('Search for “zzzz”')
    fireEvent.click(option)
    expect(screen.getByTestId('where').textContent).toBe('/search?q=zzzz')
  })
  test('placeholder icon when a court has no photo', () => {
    renderSearch()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'cebu' } })
    expect(screen.getByRole('option').querySelector('img')).toBeNull()
  })
})

const paddles: Paddle[] = [
  { id: 'omni', brand: 'Selkirk', model: 'OMNI Pickleball Paddle', originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, pricePhp: 1, specs: '', productReference: '', sourceUrl: '', image: { file: 'aabbccddee.webp', src: '/paddles/brand-selkirk/aabbccddee.webp', sourceUrl: '' } },
]
const renderWithPaddles = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="*" element={<><CourtSearch courts={courts} paddles={paddles} /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  )

describe('CourtSearch with paddles', () => {
  test('lists courts then paddles under group labels', () => {
    renderWithPaddles()
    fireEvent.change(screen.getByRole('combobox', { name: 'Search pickleball courts and paddles' }), { target: { value: 'pickle' } })
    const opts = screen.getAllByRole('option')
    expect(opts.map((o) => o.getAttribute('data-group'))).toEqual(['Courts', null, 'Paddles'])
    expect(opts[2].textContent).toContain('Selkirk')
    expect(opts[2].querySelector('img')?.getAttribute('src')).toBe('/paddles/brand-selkirk/aabbccddee.webp')
    fireEvent.click(opts[2])
    expect(screen.getByTestId('where').textContent).toBe('/paddles?q=OMNI%20Pickleball%20Paddle')
  })
  test('Enter always opens the search results page; empty Enter browses courts', () => {
    renderWithPaddles()
    const box = screen.getByRole('combobox')
    fireEvent.change(box, { target: { value: 'selkirk' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.getByTestId('where').textContent).toBe('/search?q=selkirk')
    fireEvent.change(box, { target: { value: '  ' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.getByTestId('where').textContent).toBe('/courts')
  })
})
