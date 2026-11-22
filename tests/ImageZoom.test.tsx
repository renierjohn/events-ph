// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { ImageZoom } from '../src/components/ImageZoom.tsx'
import PaddleList from '../src/pages/PaddleList.tsx'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const scaleOf = () => screen.getByRole('dialog').querySelector('img')!.style.transform

test('zoom buttons, keys and reset change the scale; Escape closes', () => {
  const onClose = vi.fn()
  render(<ImageZoom src="/p.webp" alt="OMNI" caption="Selkirk · OMNI" onClose={onClose} />)
  expect(screen.getByRole('dialog', { name: 'Zoomed image: OMNI' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Close image' })).toBe(document.activeElement)
  expect(screen.getByRole('button', { name: 'Zoom out' })).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
  expect(screen.getByRole('status').textContent).toBe('150%')
  expect(scaleOf()).toContain('scale(1.5)')
  fireEvent.keyDown(window, { key: '+' })
  expect(screen.getByRole('status').textContent).toBe('225%')
  fireEvent.keyDown(window, { key: '0' })
  expect(screen.getByRole('status').textContent).toBe('100%')
  for (let i = 0; i < 10; i++) fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
  expect(screen.getByRole('status').textContent).toBe('500%')
  fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
  expect(screen.getByRole('status').textContent).toBe('100%')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(onClose).toHaveBeenCalledOnce()
})

test('clicking a paddle image opens the zoom viewer', async () => {
  const paddle = { id: 'omni', brand: 'Selkirk', model: 'OMNI', originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, pricePhp: 1, specs: '', productReference: '', sourceUrl: '', image: { file: 'aabbccddee.webp', src: '/paddles/brand-selkirk/aabbccddee.webp', sourceUrl: '' } }
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([paddle]))))
  render(<MemoryRouter initialEntries={['/paddles']}><PaddleList /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Zoom image: Selkirk OMNI' }))
  expect(screen.getByRole('dialog').querySelector('img')?.getAttribute('src')).toBe('/paddles/brand-selkirk/aabbccddee.webp')
  fireEvent.click(screen.getByRole('button', { name: 'Close image' }))
  expect(screen.queryByRole('dialog')).toBeNull()
})
