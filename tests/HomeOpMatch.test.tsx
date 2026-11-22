// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Home from '../src/pages/Home.tsx'
import { encodeSession, generateRound, newSession, STORAGE_KEY } from '../src/data/opMatch.ts'

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname + l.search}</p> }
const mount = (url = '/') => render(<MemoryRouter initialEntries={[url]}><Home /><Where /></MemoryRouter>)
beforeEach(() => { localStorage.clear(); vi.stubGlobal('fetch', vi.fn(async () => new Response('[]'))) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!)

test('Create OP Match replaces the banner, generates rounds and saves every step', () => {
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Create OP Match' }))
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(screen.getByRole('heading', { level: 1, name: 'OP Match generator' })).toBe(document.activeElement)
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
