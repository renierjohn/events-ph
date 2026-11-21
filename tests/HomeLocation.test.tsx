// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import Home from '../src/pages/Home.tsx'
import type { Coordinates, CourtIndexItem } from '../src/types/court.ts'

// Exercise the real distance filter and location flow without loading map tiles in jsdom.
vi.mock('../src/components/NearbyMap.tsx', () => ({
  NearbyMap: ({ location }: { location: Coordinates }) => <div role="region" aria-label="Map of courts near your location" data-lat={location.lat} data-lng={location.lng} />,
}))

const courts: CourtIndexItem[] = [
  { slug: 'near', name: 'Nearby court', city: 'Taguig', province: '', rating: 4, reviews: 2, coordinates: { lat: 14.01, lng: 121 }, thumbnail: null, address: null },
  { slug: 'edge', name: 'Almost five km', city: 'Taguig', province: '', rating: 4, reviews: 2, coordinates: { lat: 14.0449, lng: 121 }, thumbnail: null, address: null },
  { slug: 'far', name: 'Outside five km', city: 'Taguig', province: '', rating: 4, reviews: 2, coordinates: { lat: 14.046, lng: 121 }, thumbnail: null, address: null },
]
let success: PositionCallback
let failure: PositionErrorCallback
const getCurrentPosition = vi.fn((ok: PositionCallback, fail: PositionErrorCallback) => { success = ok; failure = fail })
const locate = () => fireEvent.click(screen.getByRole('button', { name: 'Find courts near me' }))
const position = (lat = 14, lng = 121) => ({ coords: { latitude: lat, longitude: lng, accuracy: 30 } }) as GeolocationPosition
const mount = () => render(<MemoryRouter><Home /></MemoryRouter>)

beforeEach(() => {
  getCurrentPosition.mockClear()
  vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(courts), { headers: { 'content-type': 'application/json' } })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('crosshair precedes Search and requests location only when activated', () => {
  mount()
  expect(getCurrentPosition).not.toHaveBeenCalled()
  const button = screen.getByRole('button', { name: 'Find courts near me' })
  expect(button.nextElementSibling).toBe(screen.getByRole('button', { name: 'Search', exact: true }))
  locate()
  expect(getCurrentPosition).toHaveBeenCalledTimes(1)
  expect(getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), expect.objectContaining({ maximumAge: 0, timeout: 15000 }))
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(screen.getByText('Finding your location…')).toBeTruthy()
})

test('centers on the device location and lists only courts within five km, nearest first', async () => {
  mount(); locate()
  const status = screen.getByText('Finding your location…').closest('[role="status"]')!
  act(() => success(position()))
  const results = await screen.findByRole('region', { name: 'Courts within 5 km' })
  await within(results).findByText('2 courts within 5 km')
  const titles = [...results.querySelectorAll('.ncard-title')].map(e => e.textContent)
  expect(titles).toEqual(['Nearby court', 'Almost five km'])
  expect(status.isConnected).toBe(true)
  expect(status.textContent).toContain('2 courts within 5 km')
  expect(within(results).getAllByText('1.1 km away').some(e => !e.closest('[aria-hidden="true"]'))).toBe(true)
  const map = screen.getByRole('region', { name: 'Map of courts near your location' })
  expect(map.getAttribute('data-lat')).toBe('14')
  expect(map.getAttribute('data-lng')).toBe('121')
})

test('permission denial offers retry and back restores keyboard focus', async () => {
  mount(); locate()
  act(() => failure({ code: 1 } as GeolocationPositionError))
  expect(screen.getByRole('alert').textContent).toContain('Location access was denied')
  fireEvent.click(screen.getByRole('button', { name: 'Try location again' }))
  expect(getCurrentPosition).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByRole('button', { name: 'Back to search' }))
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Find courts near me' })))
  act(() => success(position()))
  expect(screen.queryByRole('region', { name: 'Map of courts near your location' })).toBeNull()
})

test('a location with no nearby courts shows an empty state and keeps the map', async () => {
  mount(); locate(); act(() => success(position(0, 0)))
  const results = await screen.findByRole('region', { name: 'Courts within 5 km' })
  expect(await within(results).findByText('No courts within 5 km yet')).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Map of courts near your location' })).toBeTruthy()
})

test('unsupported geolocation keeps a way back to search', () => {
  vi.stubGlobal('navigator', {})
  mount(); locate()
  expect(screen.getByRole('alert').textContent).toContain('doesn’t support location')
  fireEvent.click(screen.getByRole('button', { name: 'Back to search' }))
  expect(screen.getByRole('combobox')).toBeTruthy()
})

test('location timeout gives an actionable error', () => {
  mount(); locate(); act(() => failure({ code: 3 } as GeolocationPositionError))
  expect(screen.getByRole('alert').textContent).toContain('timed out')
})
