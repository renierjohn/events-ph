// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Home from '../src/pages/Home.tsx'
import { encodeSession, generateRound, newSession, STORAGE_KEY } from '../src/data/opMatch.ts'
import { fromCloud, toCloud } from '../src/data/matchCloud.ts'

const cloud = vi.hoisted(() => ({ recent: [] as unknown[], feeds: [] as unknown[], synced: [] as unknown[] }))
vi.mock('../src/data/matchCloud.ts', async importOriginal => ({
  ...(await importOriginal<object>()),
  useRecentMatches: (feed: unknown) => { cloud.feeds.push(feed); return feed ? cloud.recent : null },
  useMatchSync: (session: unknown) => { cloud.synced.push(session); return 'off' },
  useLatestActivity: (feed: unknown) => (feed ? (cloud.recent as { id: string; updatedAt: number }[]).map(m => ({ id: m.id, updatedAt: m.updatedAt })) : []),
}))

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname + l.search}</p> }
const mount = (url = '/') => render(<MemoryRouter initialEntries={[url]}><Home /><Where /></MemoryRouter>)
beforeEach(() => { localStorage.clear(); vi.stubGlobal('fetch', vi.fn(async () => new Response('[]'))) })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); cloud.recent = []; cloud.feeds = []; cloud.synced = [] })
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!)

test('Create OP Match replaces the banner, generates rounds and saves every step', () => {
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Create Match' }))
  fireEvent.click(within(screen.getByRole('group', { name: 'Choose match type' })).getByRole('button', { name: 'Open Play' }))
  expect(screen.queryByRole('combobox', { name: /Search pickleball/ })).toBeNull()
  expect(screen.getByRole('heading', { level: 1, name: 'Open Play generator' })).toBe(document.activeElement)
  fireEvent.change(screen.getByLabelText(/Players/), { target: { value: 'Ana, Ben\nCy\nDee' } })
  fireEvent.click(screen.getByRole('button', { name: /Generate first round/ }))
  expect(screen.getByRole('heading', { name: 'Round 1' })).toBeTruthy()
  expect(stored().session.rounds).toHaveLength(1)
  const next = screen.getByRole('button', { name: /Next round/ })
  expect(next).toHaveProperty('disabled', true)
  const court = screen.getByRole('article', { name: 'Court 1' })
  fireEvent.click(within(court).getAllByRole('button')[0])
  expect(stored().session.rounds[0].matches[0].winner).toBe(0)
  fireEvent.click(next)
  expect(screen.getByRole('heading', { name: 'Round 2' })).toBeTruthy()
  expect(stored().session.log[0].text).toMatch(/^Round 2 generated/)
  expect(screen.getByRole('group', { name: 'Share this match' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Back to search' }))
  expect(screen.getByRole('combobox')).toBeTruthy()
  expect(stored().open).toBe(false)
})

test('saved match reopens after reload', () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ session: generateRound(newSession('Club night', 'doubles', 1, ['A', 'B', 'C', 'D'])), open: true }))
  mount()
  expect(screen.getByRole('heading', { level: 1, name: 'Club night' })).toBeTruthy()
})

test('a share link opens the match and is removed from the address', () => {
  const code = encodeSession(generateRound(newSession('Shared night', 'singles', 1, ['A', 'B'])))
  mount(`/?op=${code}`)
  expect(screen.getByRole('heading', { level: 1, name: 'Shared night' })).toBeTruthy()
  expect(screen.getByTestId('where').textContent).toBe('/')
  expect(stored().session.title).toBe('Shared night')
})

test('a share link asks before replacing a different saved match', () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ session: newSession('Mine', 'doubles', 1, ['A', 'B', 'C', 'D']), open: false }))
  mount(`/?op=${encodeSession(newSession('Theirs', 'singles', 1, ['X', 'Y']))}`)
  expect(screen.getByRole('heading', { level: 1, name: 'Mine' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Open shared match' }))
  expect(screen.getByRole('heading', { level: 1, name: 'Theirs' })).toBeTruthy()
  expect(stored().session.title).toBe('Theirs')
})

test('Create Match → King of the Court keeps winners on court and keeps a saved OP match until replaced', () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ session: newSession('My OP', 'doubles', 1, ['A', 'B', 'C', 'D']), open: false }))
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Create Match' }))
  fireEvent.click(screen.getByRole('button', { name: 'King of the Court' }))
  expect(screen.getByRole('heading', { level: 1, name: 'King of the Court generator' })).toBeTruthy()
  expect(screen.getByText(/replaces your saved Open Play “My OP”/)).toBeTruthy()
  expect(stored().session.title).toBe('My OP')
  fireEvent.change(screen.getByLabelText(/Players/), { target: { value: 'A, B, C, D, E, F' } })
  fireEvent.click(screen.getByRole('button', { name: /Generate first round/ }))
  expect(stored().session.mode).toBe('king')
  fireEvent.click(within(screen.getByRole('article', { name: 'Court 1' })).getAllByRole('button')[0])
  fireEvent.click(screen.getByRole('button', { name: 'Next round · Winners stay' }))
  const [r1, r2] = stored().session.rounds
  expect(r2.matches[0].teams[0]).toEqual(r1.matches[0].teams[0])
  expect(r2.matches[0].teams[1]).toEqual(r1.resting)
  expect(screen.getByText('Up next:')).toBeTruthy()
})

const listed = [{ slug: 'smash-club', name: 'Smash Club', city: 'Taguig', province: 'Metro Manila', rating: 4.5, reviews: 10, coordinates: { lat: 14, lng: 121 }, thumbnail: null, address: '' }]
const openSetup = async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes('court') ? listed : []), { headers: { 'content-type': 'application/json' } })))
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Create Match' }))
  fireEvent.click(screen.getByRole('button', { name: 'Open Play' }))
  return screen.getByRole('combobox', { name: /Court name/ })
}

test('court name suggests listed courts and saves the picked one', async () => {
  const input = await openSetup()
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: 'sma' } })
  fireEvent.click(await screen.findByRole('option', { name: /Smash Club/ }))
  expect((input as HTMLInputElement).value).toBe('Smash Club')
  fireEvent.change(screen.getByLabelText(/Players/), { target: { value: 'A, B, C, D' } })
  fireEvent.click(screen.getByRole('button', { name: /Generate first round/ }))
  expect(stored().session.court).toEqual({ name: 'Smash Club', slug: 'smash-club' })
  expect(screen.getByRole('link', { name: 'Smash Club' }).getAttribute('href')).toBe('/courts/smash-club')
})

test('an unlisted court name is offered as a new court and saved', async () => {
  const input = await openSetup()
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: 'Barangay Gym' } })
  fireEvent.click(screen.getByRole('option', { name: /Add “Barangay Gym”/ }))
  fireEvent.change(screen.getByLabelText(/Players/), { target: { value: 'A, B' } })
  fireEvent.click(screen.getByRole('radio', { name: 'Singles' }))
  fireEvent.click(screen.getByRole('button', { name: /Generate first round/ }))
  expect(stored().session.court).toEqual({ name: 'Barangay Gym' })
  expect(screen.getByText('Barangay Gym')).toBeTruthy()
})

test('Create Match → Recent Matches replaces the banner with every match, linking listed courts', () => {
  const now = Date.now()
  const listedCourt = generateRound(newSession('Court night', 'singles', 1, ['A', 'B'], now, 'op', { name: 'Smash Club', slug: 'smash-club' }), () => .2)
  const custom = generateRound(newSession('Gym night', 'singles', 1, ['C', 'D'], now - 1000, 'king', { name: 'Barangay Gym' }), () => .2)
  cloud.recent = fromCloud({ [listedCourt.id!]: toCloud(listedCourt, 'u1', now), [custom.id!]: toCloud(custom, 'u2', now) })
  mount()
  expect(cloud.feeds.every(f => f === null)).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: /^Create Match\s*\(new activity\)$/ }))
  const menu = within(screen.getByRole('group', { name: 'Choose match type' })).getAllByRole('button').map(b => b.textContent)
  expect(menu.map(t => t?.replace(/\s+/g, ' ').trim())).toEqual(['Open Play', 'King of the Court', 'Recent Matches (new activity)'])
  fireEvent.click(screen.getByRole('button', { name: /Recent Matches/ }))
  expect(cloud.feeds.at(-1)).toBe('all')
  expect(screen.getByRole('heading', { level: 1, name: 'Recent matches' })).toBe(document.activeElement)
  expect(screen.queryByRole('combobox', { name: /Search pickleball/ })).toBeNull()
  const listed = screen.getByRole('article', { name: 'Court night' })
  expect(within(listed).getByRole('link', { name: 'Smash Club' }).getAttribute('href')).toBe('/courts/smash-club')
  const typed = screen.getByRole('article', { name: 'Gym night' })
  expect(within(typed).getByText('Barangay Gym')).toBeTruthy()
  expect(within(typed).queryByRole('link', { name: 'Barangay Gym' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Back to search' }))
  expect(screen.getByRole('combobox', { name: /Search pickleball/ })).toBeTruthy()
  expect(screen.getByRole('button', { name: /^Create Match/ }).querySelector('.op-dot')).toBeNull()
})

test('the homepage match is handed to sync', () => {
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Create Match' }))
  fireEvent.click(screen.getByRole('button', { name: 'Open Play' }))
  fireEvent.change(screen.getByLabelText(/Players/), { target: { value: 'A, B, C, D' } })
  fireEvent.click(screen.getByRole('button', { name: /Generate first round/ }))
  expect((cloud.synced.at(-1) as { title: string }).title).toBe(stored().session.title)
})
