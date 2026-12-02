// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { fromCloud, toCloud } from '../src/data/matchCloud.ts'
import { generateRound, newSession } from '../src/data/opMatch.ts'

const recent = vi.hoisted(() => ({ value: [] as unknown[] }))
vi.mock('../src/components/NearbyMap.tsx', () => ({ NearbyMap: () => <div /> }))
vi.mock('../src/data/matchCloud.ts', async importOriginal => ({
  ...(await importOriginal<object>()),
  useRecentMatches: () => recent.value,
  useMatchSync: () => 'saved',
}))
const { default: CourtDetail } = await import('../src/pages/CourtDetail.tsx')

const court = {
  slug: 'smash', placeId: 'p', name: 'Smash Club', category: 'Pickleball court', rating: 4.5, reviews: 10, address: 'Taguig', phone: null, website: null,
  plusCode: null, hours: null, city: 'Taguig', province: 'Metro Manila', coordinates: { lat: 14, lng: 121 }, mapsUrl: 'https://maps.google.com', thumbnail: null,
  images: [], scrapedAt: '2026-01-01', r2: { complete: true },
}
beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('meta.json') ? court : []), { headers: { 'content-type': 'application/json' } })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); recent.value = [] })
const mount = () => render(<MemoryRouter initialEntries={['/courts/smash']}><Routes><Route path="/courts/:slug" element={<CourtDetail />} /></Routes></MemoryRouter>)

test('no Recent Matches button when the court has none', async () => {
  mount()
  await screen.findByRole('button', { name: 'Create Match' })
  expect(screen.queryByRole('button', { name: /Recent Matches/ })).toBeNull()
})

test('Recent Matches lists matches by date in the round card, read-only, with an no copy link', async () => {
  const now = Date.now()
  const today = generateRound(newSession('Evening KOTC', 'singles', 1, ['Ana', 'Ben', 'Cy'], now, 'king'), () => .3)
  const old = generateRound(newSession('Last week', 'singles', 1, ['Dee', 'Eli'], now - 7 * 86_400_000), () => .3)
  recent.value = fromCloud({ [today.id!]: toCloud(today, 'u1', now), [old.id!]: toCloud(old, 'u2', now) })
  const { container } = mount()
  const button = await screen.findByRole('button', { name: /^Recent Matches \(2\)\s*\(new activity\)$/ })
  expect(button.querySelector('.op-dot')).toBeTruthy()
  fireEvent.click(button)
  expect(screen.getByRole('heading', { level: 2, name: 'Recent matches' })).toBe(document.activeElement)
  const card = container.querySelector('section.op-card.op-round')!
  expect(card).toBeTruthy()
  const groups = [...card.querySelectorAll<HTMLElement>(':scope > .op-recent-day')]
  expect(groups.map(g => g.getAttribute('aria-label'))[0]).toBe('Today')
  expect(groups).toHaveLength(2)
  const match = within(groups[0]).getByRole('article', { name: 'Evening KOTC' })
  expect(within(match).getByRole('article', { name: 'Court 1' }).querySelectorAll('button:not(:disabled)')).toHaveLength(0)
  expect(within(match).getByText(/Up next/)).toBeTruthy()
  const standings = within(match).getByRole('region', { name: 'Players & standings' })
  expect(within(standings).getAllByRole('row')).toHaveLength(4)
  const activity = within(match).getByRole('region', { name: 'Activity' })
  expect(within(activity).getByText(/Round 1 generated/)).toBeTruthy()
  expect(within(activity).getByText('Session created with 3 players')).toBeTruthy()
  expect(within(match).queryByRole('link', { name: 'Open a copy' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Back to court' }))
  expect(container.querySelector('.court-grid')).toBeTruthy()
  // Opening the list marks it seen.
  expect(screen.getByRole('button', { name: /^Recent Matches \(2\)/ }).querySelector('.op-dot')).toBeNull()
})

test('the organiser sees the publish status on their match', async () => {
  mount()
  fireEvent.click(await screen.findByRole('button', { name: 'Create Match' }))
  fireEvent.click(screen.getByRole('button', { name: 'Open Play' }))
  fireEvent.change(screen.getByLabelText(/Players/), { target: { value: 'A, B, C, D' } })
  fireEvent.click(screen.getByRole('button', { name: /Generate first round/ }))
  expect(screen.getByText('Live in Recent Matches')).toBeTruthy()
})
