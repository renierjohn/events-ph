// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import PaddleList from '../src/pages/PaddleList.tsx'

const base = { originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, productReference: '', sourceUrl: 'https://example.com' }
const catalog = [
  { ...base, id: 'omni', brand: 'Selkirk', model: 'OMNI', pricePhp: 18989, specs: 'Core: 16mm PureFoam; Shape: Widebody' },
  { ...base, id: 'g2', brand: 'Gearbox', model: 'G2 Elongated', pricePhp: 7000, specs: 'Thickness: 14mm; Elongated' },
  { ...base, id: 'wood', brand: 'Franklin Sports', model: 'Activator Wooden', pricePhp: 1500, specs: 'Wood construction; Beginner' },
]
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const renderPage = (url = '/paddles') => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(catalog))))
  return render(<MemoryRouter initialEntries={[url]}><PaddleList /></MemoryRouter>)
}
const titles = () => screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent).filter(t => ['OMNI', 'G2 Elongated', 'Activator Wooden'].includes(t ?? ''))

test('keyword search and facet checkboxes filter the paddle list', async () => {
  renderPage()
  expect(await screen.findByText('3 paddles')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Search paddles'), { target: { value: 'elongated' } })
  expect(titles()).toEqual(['G2 Elongated'])
  fireEvent.change(screen.getByLabelText('Search paddles'), { target: { value: '' } })
  const thickness = within(screen.getByRole('group', { name: 'Core thickness' }))
  fireEvent.click(thickness.getByRole('checkbox', { name: /16mm/ }))
  expect(titles()).toEqual(['OMNI'])
  fireEvent.click(screen.getByRole('button', { name: 'Remove filter Core thickness: 16mm' }))
  expect(titles()).toHaveLength(3)
})

test('reads filters and sort from the URL', async () => {
  renderPage('/paddles?level=Beginner+%2F+recreational&sort=price-desc')
  expect(await screen.findByText('1 paddle found')).toBeTruthy()
  expect(titles()).toEqual(['Activator Wooden'])
})

test('shows an empty state with a clear action', async () => {
  renderPage('/paddles?q=nothing-matches')
  expect(await screen.findByText('No paddles found')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(await screen.findByText('3 paddles')).toBeTruthy()
})

test('filter groups start collapsed unless they have an active filter', async () => {
  const { container } = renderPage('/paddles?level=Beginner+%2F+recreational')
  expect(await screen.findByText('1 paddle found')).toBeTruthy()
  const open = () => [...container.querySelectorAll<HTMLDetailsElement>('details.paddle-facet')].filter(d => d.open).map(d => d.querySelector('summary span')?.textContent)
  expect(open()).toEqual(['Level'])
})

test('share links and head tags follow the active filters', async () => {
  renderPage('/paddles?thickness=16mm')
  expect(await screen.findByText('1 paddle found')).toBeTruthy()
  const share = screen.getByRole('group', { name: 'Share results' })
  const fb = within(share).getByRole('link', { name: /Facebook/ }).getAttribute('href')!
  expect(decodeURIComponent(fb)).toContain('https://events-ph.com/paddles?thickness=16mm')
  expect(document.title).toBe('1 Pickleball Paddle: 16mm | Events PH')
  expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute('content')).toBe('https://events-ph.com/paddles?thickness=16mm')
})

test('Compare: select 2–3 paddles, confirm, and see the result with a share link', async () => {
  renderPage()
  expect(await screen.findByText('3 paddles')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Compare' }))
  const confirm = screen.getByRole('button', { name: /^Confirm/ })
  fireEvent.click(screen.getByRole('button', { name: 'Add Selkirk OMNI to comparison' }))
  expect((confirm as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText('Pick at least 1 more')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Add Gearbox G2 Elongated to comparison' }))
  expect((confirm as HTMLButtonElement).disabled).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Add Franklin Sports Activator Wooden to comparison' }))
  expect(screen.getByText('3 of 3 selected')).toBeTruthy()
  fireEvent.click(confirm)
  const panel = screen.getByRole('region', { name: /OMNI vs/ })
  expect(within(panel).getByRole('table')).toBeTruthy()
  expect(within(panel).getByRole('group', { name: 'Share comparison' })).toBeTruthy()
  expect(document.title).toBe('Selkirk OMNI vs Gearbox G2 Elongated vs Franklin Sports Activator Wooden: Paddle Comparison | Events PH')
  expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('https://events-ph.com/og/paddle-compare.png?ids=omni,g2,wood')
  fireEvent.click(within(panel).getByRole('button', { name: 'Close comparison' }))
  expect(screen.queryByRole('region', { name: /OMNI vs/ })).toBeNull()
})

test('Compare: a shared ?compare= link opens the comparison directly', async () => {
  renderPage('/paddles?compare=wood,omni,g2')
  expect(await screen.findByRole('heading', { name: 'Franklin Sports Activator Wooden vs Selkirk OMNI vs Gearbox G2 Elongated' })).toBeTruthy()
})
