// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import CityCourts from '../src/pages/CityCourts.tsx'

const week = (v: string) => Object.fromEntries(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(d => [d, v]))
const court = (slug: string, city: string, rating: number, hours?: string) => ({ slug, name: `Court ${slug}`, city, province: 'Negros Oriental', rating, reviews: 5, coordinates: { lat: 9, lng: 123 }, thumbnail: null, address: null, ...(hours ? { hours: week(hours) } : {}) })
const courts = [court('a', 'Dumaguete City', 4.9, '6 PM to 12 AM'), court('b', 'Dumaguete', 4.0), court('c', 'Sibulan', 4.5), court('d', 'Sibulan', 4.1)]

beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(courts), { headers: { 'content-type': 'application/json' } }))) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const renderAt = (url: string) => render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/courts/city/:slug" element={<CityCourts />} /></Routes></MemoryRouter>)

test('city page lists its courts, highlights, FAQ and nearby cities', async () => {
  renderAt('/courts/city/dumaguete')
  expect(await screen.findByRole('heading', { level: 1, name: 'Pickleball Courts in Dumaguete' })).toBeTruthy()
  expect(screen.getByLabelText('Court results').querySelectorAll('.card')).toHaveLength(2)
  expect(screen.getByRole('heading', { name: 'Open late' })).toBeTruthy()
  expect(screen.getByText('How many pickleball courts are in Dumaguete?')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Sibulan · 2' }).getAttribute('href')).toBe('/courts/city/sibulan')
  expect(document.title).toBe('Pickleball Courts in Dumaguete (2) | Events PH')
})

test('unknown city shows not found', async () => {
  renderAt('/courts/city/atlantis')
  expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy()
})
