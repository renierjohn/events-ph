// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import CourtDetail from '../src/pages/CourtDetail.tsx'
import { STORAGE_KEY, courtStorageKey, encodeSession, generateRound, newSession } from '../src/data/opMatch.ts'

vi.mock('../src/components/NearbyMap.tsx', () => ({ NearbyMap: () => <div /> }))
const court = {
  slug: 'smash', placeId: 'p', name: 'Smash Club', category: 'Pickleball court', rating: 4.5, reviews: 10, address: 'Taguig', phone: null, website: null,
  plusCode: null, hours: null, city: 'Taguig', province: 'Metro Manila', coordinates: { lat: 14, lng: 121 }, mapsUrl: 'https://maps.google.com', thumbnail: null,
  images: [], scrapedAt: '2026-01-01', r2: { complete: true },
}
beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('meta.json') ? court : []), { headers: { 'content-type': 'application/json' } })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const mount = (url = '/courts/smash') => render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/courts/:slug" element={<CourtDetail />} /></Routes></MemoryRouter>)

test('Create Match → Open Play and Explore FireLab sit above Plan your visit and replaces the court grid', async () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ session: newSession('Homepage match', 'doubles', 1, ['W', 'X', 'Y', 'Z']), open: false }))
  const { container } = mount()
  const button = await screen.findByRole('button', { name: 'Create Match' })
  const fireLab = screen.getByRole('link', { name: 'Explore FireLab' })
  expect(button.parentElement?.nextElementSibling).toBe(fireLab)
  expect(fireLab.getAttribute('href')).toBe('/firelab')
  expect(fireLab.nextElementSibling?.querySelector('h2')?.textContent).toBe('Plan your visit')
  fireEvent.click(button)
  fireEvent.click(screen.getByRole('button', { name: 'Open Play' }))
  expect(container.querySelector('.court-grid')).toBeNull()
  expect(screen.getByRole('heading', { level: 2, name: 'Open Play generator' })).toBe(document.activeElement)
  expect((screen.getByLabelText('Session name') as HTMLInputElement).value).toBe('Open play at Smash Club')
  fireEvent.change(screen.getByLabelText(/Players/), { target: { value: 'A, B, C, D' } })
  fireEvent.click(screen.getByRole('button', { name: /Generate first round/ }))
  expect(screen.getByRole('heading', { name: 'Round 1' })).toBeTruthy()
  // Each page keeps its own match: the homepage one is untouched.
  const saved = JSON.parse(localStorage.getItem(courtStorageKey('smash'))!)
  expect(saved.session.title).toBe('Open play at Smash Club')
  expect(saved.session.court).toEqual({ name: 'Smash Club', slug: 'smash' })
  expect(screen.queryByRole('combobox', { name: /Court name/ })).toBeNull()
  expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).session.title).toBe('Homepage match')
  const share = within(screen.getByRole('group', { name: 'Share this match' })).getByRole('link', { name: /Share on Facebook/ }).getAttribute('href')!
  expect(decodeURIComponent(share)).toContain('https://events-ph.com/courts/smash?op=')
  fireEvent.click(screen.getByRole('button', { name: 'Back to court' }))
  expect(container.querySelector('.court-grid')).toBeTruthy()
})

test('a court share link opens that court\'s match', async () => {
  const code = encodeSession(generateRound(newSession('Shared court night', 'singles', 1, ['A', 'B'])))
  mount(`/courts/smash?op=${code}`)
  expect(await screen.findByRole('heading', { level: 2, name: 'Shared court night' })).toBeTruthy()
  expect(JSON.parse(localStorage.getItem(courtStorageKey('smash'))!).session.title).toBe('Shared court night')
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
})
