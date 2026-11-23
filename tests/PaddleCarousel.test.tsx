// @vitest-environment jsdom
import { act, cleanup, fireEvent, render as baseRender, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import PaddleCarousel from '../src/components/PaddleCarousel.tsx'
import type { Paddle } from '../src/types/paddle.ts'

const render = (ui: ReactElement) => baseRender(ui, { wrapper: MemoryRouter })

const catalog: Paddle[] = ['Acme', 'Acme', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf'].map((brand, i) => ({
  id: String(i), brand, model: `Model ${i}`, pricePhp: 6000 + i, originalPrice: 100,
  currency: 'USD', exchangeRateToPhp: 58, specs: '16mm carbon', productReference: `REF-${i}`, sourceUrl: `https://example.com/${i}`,
}))
let reduced = false
const move = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  reduced = false
  move.mockReset()
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: reduced, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(238)
  HTMLElement.prototype.scrollTo = move
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })

it('renders six distinct brands in source order with prices and brand-filtered paddle links', () => {
  const { container } = render(<PaddleCarousel paddles={catalog} error={false} onRetry={vi.fn()} />)
  const cards = container.querySelectorAll('.paddle-card')
  expect(cards).toHaveLength(6)
  expect([...cards].map(card => card.querySelector('.paddle-brand')?.textContent)).toEqual(['Acme', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'])
  expect(screen.queryByText('Model 1')).toBeNull()
  expect(screen.getByText(/₱6,000/)).toBeTruthy()
  expect(screen.getAllByRole('link').filter(link => link.getAttribute('href') !== '/paddles')).toHaveLength(6)
  expect(screen.getByRole('link', { name: 'Compare all paddles →' }).getAttribute('href')).toBe('/paddles')
  const explore = screen.getByRole('link', { name: 'Explore Acme paddles' })
  expect(explore.getAttribute('href')).toBe('/paddles?brand=Acme')
  expect(explore.getAttribute('target')).toBeNull()
})

it('advances one card every four seconds, wraps, and pauses on hover', () => {
  const { container } = render(<PaddleCarousel paddles={catalog} error={false} onRetry={vi.fn()} />)
  act(() => vi.advanceTimersByTime(4000))
  expect(move).toHaveBeenLastCalledWith({ left: 254, behavior: 'smooth' })
  act(() => vi.advanceTimersByTime(4000))
  expect(move).toHaveBeenLastCalledWith({ left: 508, behavior: 'smooth' })
  act(() => vi.advanceTimersByTime(4000))
  expect(move).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' })
  fireEvent.mouseEnter(container.querySelector('section')!)
  act(() => vi.advanceTimersByTime(8000))
  expect(move).toHaveBeenCalledTimes(3)
  fireEvent.mouseLeave(container.querySelector('section')!)
  act(() => vi.advanceTimersByTime(4000))
  expect(move).toHaveBeenCalledTimes(4)
  fireEvent.click(screen.getByRole('button', { name: 'Pause automatic scrolling' }))
  act(() => vi.advanceTimersByTime(8000))
  expect(move).toHaveBeenCalledTimes(4)
})

it('stops autoplay on card focus until explicitly restarted and supports keyboard movement', () => {
  const { container } = render(<PaddleCarousel paddles={catalog} error={false} onRetry={vi.fn()} />)
  fireEvent.focus(screen.getAllByRole('link')[0])
  fireEvent.blur(screen.getAllByRole('link')[0])
  act(() => vi.advanceTimersByTime(8000))
  expect(move).not.toHaveBeenCalled()
  fireEvent.keyDown(container.querySelector('.paddle-track')!, { key: 'ArrowRight' })
  expect(move).toHaveBeenLastCalledWith({ left: 254, behavior: 'smooth' })
  fireEvent.click(screen.getByRole('button', { name: 'Start automatic scrolling' }))
  act(() => vi.advanceTimersByTime(4000))
  expect(move).toHaveBeenLastCalledWith({ left: 508, behavior: 'smooth' })
})

it('disables autoplay for reduced motion and moves instantly with manual controls', () => {
  reduced = true
  render(<PaddleCarousel paddles={catalog} error={false} onRetry={vi.fn()} />)
  act(() => vi.advanceTimersByTime(12000))
  expect(move).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Next paddles' }))
  expect(move).toHaveBeenLastCalledWith({ left: 254, behavior: 'instant' })
  fireEvent.click(screen.getByRole('button', { name: 'Previous paddles' }))
  expect(move).toHaveBeenLastCalledWith({ left: 0, behavior: 'instant' })
  expect((screen.getByRole('button', { name: 'Start automatic scrolling' }) as HTMLButtonElement).disabled).toBe(true)
})

it('arrow keys on a focused brand link do not scroll that link out of view', () => {
  render(<PaddleCarousel paddles={catalog} error={false} onRetry={vi.fn()} />)
  const link = screen.getAllByRole('link')[0]
  fireEvent.focus(link)
  fireEvent.keyDown(link, { key: 'ArrowRight' })
  expect(move).not.toHaveBeenCalled()
})

it('stops autoplay after pointer interaction so manual swiping can finish', () => {
  const { container } = render(<PaddleCarousel paddles={catalog} error={false} onRetry={vi.fn()} />)
  fireEvent.pointerDown(container.querySelector('.paddle-track')!)
  act(() => vi.advanceTimersByTime(8000))
  expect(move).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Start automatic scrolling' })).toBeTruthy()
})

it('shows loading, empty and retry states, and never links to an unsafe URL', () => {
  const retry = vi.fn()
  const { rerender } = render(<PaddleCarousel paddles={null} error={false} onRetry={retry} />)
  expect(screen.getByRole('status').textContent).toContain('Loading paddles')
  rerender(<PaddleCarousel paddles={[]} error={false} onRetry={retry} />)
  expect(screen.getByText(/No paddles available/)).toBeTruthy()
  rerender(<PaddleCarousel paddles={null} error onRetry={retry} />)
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(retry).toHaveBeenCalledOnce()
  rerender(<PaddleCarousel paddles={[{ ...catalog[0], sourceUrl: 'javascript:alert(1)' }]} error={false} onRetry={retry} />)
  expect(screen.queryAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/paddles?brand=Acme', '/paddles'])
})

it('shows an imported image and falls back to artwork if the file fails to load', () => {
  const paddle = { ...catalog[0], image: { file: 'aabbccddee.webp', src: '/paddles/0/aabbccddee.webp', sourceUrl: 'https://example.com/photo.jpg' } }
  render(<PaddleCarousel paddles={[paddle]} error={false} onRetry={vi.fn()} />)
  const image = screen.getByRole('img', { name: paddle.model })
  expect(image.getAttribute('src')).toBe(paddle.image.src)
  fireEvent.error(image)
  expect(screen.queryByRole('img', { name: paddle.model })).toBeNull()
  expect(screen.getByText('PADDLE ILLUSTRATION')).toBeTruthy()
})
