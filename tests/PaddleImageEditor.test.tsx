// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import PaddleImageEditor from '../src/debug/PaddleImageEditor.tsx'
import type { Paddle } from '../src/types/paddle.ts'

const paddle: Paddle = { id: 'one', brand: 'Acme', model: 'Control (14mm / 16mm)', originalPrice: 100, currency: 'USD', exchangeRateToPhp: 58, pricePhp: 6000, specs: 'Carbon', productReference: 'AC-1', sourceUrl: 'https://example.com/product' }
const saved = { ...paddle, image: { file: 'one.webp', src: '/paddles/one.webp', sourceUrl: 'https://images.example.com/paddle.jpg', pageUrl: 'https://example.com/product' } }
let blocked = false
beforeEach(() => {
  blocked = false
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: !blocked,
    json: async () => blocked ? { error: 'Google requires CAPTCHA. Use manual upload.' } : url.endsWith('/search') ? { query: 'Acme Control pickleball paddle', provider: 'google', results: [{ imageUrl: saved.image.sourceUrl, thumbnailUrl: 'https://images.example.com/thumb.jpg', title: 'Acme Control paddle', pageUrl: saved.image.pageUrl }] } : saved,
  })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('searches a concise query and imports the selected full image with source metadata', async () => {
  const onSaved = vi.fn()
  render(<PaddleImageEditor paddle={paddle} disabled={false} onSaved={onSaved} onClose={vi.fn()} />)
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: /Images for Acme/ }))
  const input = screen.getByLabelText('Image search query') as HTMLInputElement
  expect(input.value).toBe('')
  expect(input.placeholder).toBe(paddle.model)
  fireEvent.click(screen.getByRole('button', { name: 'Search Google Images' }))
  expect(await screen.findByAltText('Acme Control paddle')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Image source' }).getAttribute('href')).toBe(saved.image.pageUrl)
  fireEvent.click(screen.getByRole('button', { name: 'Use image' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved))
  expect(fetch).toHaveBeenLastCalledWith('/__debug/paddles/one/images/import', expect.objectContaining({ method: 'POST', body: JSON.stringify({ imageUrl: saved.image.sourceUrl, pageUrl: saved.image.pageUrl }) }))
  expect(await screen.findByText(/Image saved locally/)).toBeTruthy()
})

it('offers a local upload after a blocked Google search and sends raw image bytes', async () => {
  const onSaved = vi.fn()
  render(<PaddleImageEditor paddle={paddle} disabled={false} onSaved={onSaved} onClose={vi.fn()} />)
  blocked = true
  fireEvent.click(screen.getByRole('button', { name: 'Search Google Images' }))
  expect((await screen.findByRole('alert')).textContent).toContain('CAPTCHA')
  expect(screen.getByText(/Upload a local image or import a direct image URL/)).toBeTruthy()
  const google = screen.getByRole('link', { name: 'Open Google Images' })
  expect(google.getAttribute('href')).toBe(`https://www.google.com/search?udm=2&q=${encodeURIComponent(paddle.model)}`)
  expect(google.getAttribute('target')).toBe('_blank')
  blocked = false
  const file = new File(['image'], 'paddle.png', { type: 'image/png' })
  fireEvent.change(screen.getByLabelText('Upload image file'), { target: { files: [file] } })
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved))
  expect(fetch).toHaveBeenLastCalledWith('/__debug/paddles/one/image', expect.objectContaining({ method: 'POST', body: file, headers: { 'content-type': 'image/png', 'x-debug': '1' } }))
})

it('imports a manual URL and removes the current image only after confirmation', async () => {
  const onSaved = vi.fn()
  const { rerender } = render(<PaddleImageEditor paddle={saved} disabled={false} onSaved={onSaved} onClose={vi.fn()} />)
  expect(screen.getByAltText(/Current image for Acme/).getAttribute('src')).toBe(saved.image.src)
  fireEvent.change(screen.getByLabelText('Image URL'), { target: { value: 'https://example.com/manual.jpg' } })
  fireEvent.click(screen.getByRole('button', { name: 'Import image URL' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  fireEvent.click(screen.getByRole('button', { name: 'Remove image' }))
  expect(onSaved).toHaveBeenCalledOnce()
  vi.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => paddle } as Response)
  fireEvent.click(screen.getByRole('button', { name: 'Confirm remove image' }))
  await waitFor(() => expect(onSaved).toHaveBeenLastCalledWith(paddle))
  rerender(<PaddleImageEditor paddle={paddle} disabled={false} onSaved={onSaved} onClose={vi.fn()} />)
  expect(screen.queryByAltText(/Current image for Acme/)).toBeNull()
})

it('locks image actions while the catalog is uploading', () => {
  render(<PaddleImageEditor paddle={saved} disabled onSaved={vi.fn()} onClose={vi.fn()} />)
  expect((screen.getByRole('button', { name: 'Search Google Images' }) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByLabelText('Upload image file') as HTMLInputElement).disabled).toBe(true)
  expect((screen.getByRole('button', { name: 'Remove image' }) as HTMLButtonElement).disabled).toBe(true)
})

it('searches the paddle model when the query box is empty, or the typed query', async () => {
  render(<PaddleImageEditor paddle={{ ...paddle, model: 'Acme Control (Red / Blue)' }} disabled={false} onSaved={vi.fn()} onClose={vi.fn()} />)
  const input = screen.getByLabelText('Image search query') as HTMLInputElement
  expect(input.placeholder).toBe('Acme Control (Red / Blue)')
  expect(screen.getByRole('link', { name: 'Open Google Images' }).getAttribute('href')).toContain(encodeURIComponent('Acme Control (Red / Blue)'))
  fireEvent.click(screen.getByRole('button', { name: 'Search Google Images' }))
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('/__debug/paddles/one/images/search', expect.objectContaining({ body: JSON.stringify({ query: 'Acme Control (Red / Blue)' }) })))
  fireEvent.change(input, { target: { value: 'acme red paddle' } })
  fireEvent.click(screen.getByRole('button', { name: 'Search Google Images' }))
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith('/__debug/paddles/one/images/search', expect.objectContaining({ body: JSON.stringify({ query: 'acme red paddle' }) })))
})
