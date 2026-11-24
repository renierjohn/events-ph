// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import PaddlePage from '../src/debug/PaddlePage.tsx'

const paddle = { id: 'one', brand: 'Acme', model: 'Control', originalPrice: 100, currency: 'USD', exchangeRateToPhp: 58, pricePhp: 6000, specs: '16mm carbon', productReference: 'AC-1', sourceUrl: 'https://example.com/paddle' }
let records: typeof paddle[]
let writes: { method: string; data: unknown }[]
let endUpload: ((event: MessageEvent) => void) | undefined
beforeEach(() => {
  records = [{ ...paddle }]
  writes = []
  endUpload = undefined
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const data = init?.body ? JSON.parse(String(init.body)) : null
    if (method !== 'GET') writes.push({ method, data })
    if (url === '/__debug/jobs') return { ok: true, json: async () => ({ id: 'upload', kind: 'paddle-upload', status: 'running', lines: [] }) }
    if (method === 'POST') records.push({ ...data, id: 'two' })
    if (method === 'PUT') records[0] = { ...data, id: 'one' }
    if (method === 'DELETE') records = records.filter((item) => !url.endsWith(`/${item.id}`))
    return { ok: true, json: async () => method === 'GET' ? [...records] : method === 'DELETE' ? { deleted: 'one' } : records.at(-1) }
  }))
  vi.stubGlobal('EventSource', class {
    onmessage = null
    onerror = null
    addEventListener(_name: string, callback: (event: MessageEvent) => void) { endUpload = callback }
    close() {}
  })
  vi.stubGlobal('scrollTo', vi.fn())
  Element.prototype.scrollTo = vi.fn()
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
/** Brand groups start collapsed; open them all once the catalog has loaded. */
async function renderPage() {
  render(<PaddlePage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Expand all' }))
}

describe('paddle editor', () => {
  it('opens focused image tools, locks catalog upload while importing, and updates the paddle preview', async () => {
    await renderPage()
    await screen.findByText('Control')
    fireEvent.click(screen.getByRole('button', { name: 'Images for Acme Control' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Images for Acme Control' }))
    const pending = Promise.withResolvers<Response>()
    vi.mocked(fetch).mockReturnValueOnce(pending.promise)
    fireEvent.change(screen.getByLabelText('Upload image file'), { target: { files: [new File(['image'], 'paddle.png', { type: 'image/png' })] } })
    expect((screen.getByRole('button', { name: 'Upload to R2' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => pending.resolve({ ok: true, json: async () => ({ ...paddle, image: { file: 'one.webp', src: '/paddles/one.webp', sourceUrl: 'upload' } }) } as Response))
    expect((await screen.findByAltText('Paddle image: Acme Control')).getAttribute('src')).toBe('/paddles/one.webp')
    expect(screen.getByAltText('Current image for Acme Control')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Upload to R2' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('focuses and reveals the editor when opened without stealing focus while typing', async () => {
    await renderPage()
    await screen.findByText('Control')
    fireEvent.click(screen.getByRole('button', { name: 'Edit Acme Control' }))
    const heading = screen.getByRole('heading', { name: 'Edit paddle' })
    expect(document.activeElement).toBe(heading)
    expect(heading.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
    const model = screen.getByLabelText('Model')
    model.focus()
    fireEvent.change(model, { target: { value: 'Control 2' } })
    expect(document.activeElement).toBe(model)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Acme Control' }))
    expect(document.activeElement).toBe(heading)
    fireEvent.click(screen.getByRole('button', { name: 'Add paddle' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Add paddle' }))
  })

  it('clears the uploading announcement when an upload job fails', async () => {
    await renderPage()
    await screen.findByText('Control')
    fireEvent.click(screen.getByRole('button', { name: 'Upload to R2' }))
    await waitFor(() => expect(endUpload).toBeTypeOf('function'))
    act(() => endUpload?.(new MessageEvent('end', { data: 'failed' })))
    expect(screen.getByRole('alert').textContent).toContain('Paddle upload failed')
    expect(screen.getByRole('status').textContent).toBe('')
    expect((screen.getByRole('button', { name: 'Add paddle' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('filters paddles and preserves the supplied PHP price when editing other prices', async () => {
    await renderPage()
    await screen.findByText('Control')
    fireEvent.change(screen.getByLabelText('Search paddles'), { target: { value: 'no match' } })
    expect(screen.queryByText('Control')).toBeNull()
    fireEvent.change(screen.getByLabelText('Search paddles'), { target: { value: 'carbon' } })
    fireEvent.click(screen.getByRole('button', { name: 'Edit Acme Control' }))
    expect((screen.getByLabelText('PHP price') as HTMLInputElement).value).toBe('6000')
    fireEvent.change(screen.getByLabelText('Original price'), { target: { value: '110' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save paddle' }))
    await waitFor(() => expect(writes[0]).toMatchObject({ method: 'PUT', data: { originalPrice: 110, pricePhp: 6000 } }))
    await screen.findByText('Paddle saved locally. Upload to R2 to publish.')
  })

  it('adds a paddle with an explicitly calculated PHP price', async () => {
    await renderPage()
    await screen.findByText('Control')
    fireEvent.click(screen.getByRole('button', { name: 'Add paddle' }))
    fireEvent.change(screen.getByLabelText('Brand'), { target: { value: 'New' } })
    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'Power' } })
    fireEvent.change(screen.getByLabelText('Original price'), { target: { value: '99.99' } })
    fireEvent.change(screen.getByLabelText('Exchange rate to PHP'), { target: { value: '57.85' } })
    fireEvent.click(screen.getByRole('button', { name: 'Calculate PHP price' }))
    expect((screen.getByLabelText('PHP price') as HTMLInputElement).value).toBe('5784.42')
    fireEvent.click(screen.getByRole('button', { name: 'Save paddle' }))
    await screen.findByText('Power')
    expect(writes[0]).toMatchObject({ method: 'POST', data: { brand: 'New', model: 'Power', pricePhp: 5784.42 } })
  })

  it('requires confirmation to delete a paddle', async () => {
    await renderPage()
    await screen.findByText('Control')
    fireEvent.click(screen.getByRole('button', { name: 'Delete Acme Control' }))
    expect(writes).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Cancel delete' }))
    expect(screen.queryByRole('button', { name: 'Confirm delete' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Delete Acme Control' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }))
    await waitFor(() => expect(screen.queryByText('Control')).toBeNull())
    expect(writes[0].method).toBe('DELETE')
  })

  it('locks editing during upload and shows the final upload result', async () => {
    await renderPage()
    await screen.findByText('Control')
    fireEvent.click(screen.getByRole('button', { name: 'Upload to R2' }))
    await waitFor(() => expect(endUpload).toBeTypeOf('function'))
    expect((screen.getByRole('button', { name: 'Add paddle' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Edit Acme Control' }) as HTMLButtonElement).disabled).toBe(true)
    expect(writes[0]).toMatchObject({ data: { kind: 'paddle-upload' } })
    fireEvent.click(screen.getByRole('button', { name: 'Upload to R2' }))
    expect(writes).toHaveLength(1)
    act(() => endUpload?.(new MessageEvent('end', { data: 'done' })))
    expect(within(screen.getByRole('status')).getByText(/uploaded to R2/i)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Add paddle' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('announces load failures', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Cannot read paddle data' }) } as Response)
    render(<PaddlePage />)
    expect((await screen.findByRole('alert')).textContent).toContain('Cannot read paddle data')
  })
})

describe('brand groups', () => {
  it('start collapsed, open per brand, and open automatically while searching', async () => {
    records = [{ ...paddle }, { ...paddle, id: 'three', brand: 'Zen', model: 'Spin' }]
    render(<PaddlePage />)
    const acme = await screen.findByRole('button', { name: /Acme/ })
    expect(acme.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('Control')).toBeNull()
    fireEvent.click(acme)
    expect(screen.getByText('Control')).toBeTruthy()
    expect(screen.queryByText('Spin')).toBeNull()
    fireEvent.change(screen.getByLabelText('Search paddles'), { target: { value: 'spin' } })
    expect(screen.getByText('Spin')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search paddles'), { target: { value: '' } })
    expect(screen.queryByText('Spin')).toBeNull()
  })
})

describe('image editor navigation', () => {
  it('moves to the previous and next paddle in the filtered table order', async () => {
    records = [{ ...paddle }, { ...paddle, id: 'two', model: 'Power' }, { ...paddle, id: 'three', brand: 'Zen', model: 'Spin' }]
    await renderPage()
    await screen.findByText('Power')
    fireEvent.click(screen.getByRole('button', { name: 'Images for Acme Control' }))
    expect(screen.getByRole('heading', { name: 'Images for Acme Control' })).toBeTruthy()
    expect(screen.getByText('1 of 3')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Previous paddle' })).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('button', { name: 'Next paddle' }))
    expect(screen.getByRole('heading', { name: 'Images for Acme Power' })).toBeTruthy()
    fireEvent.keyDown(window, { key: 'ArrowRight', altKey: true })
    expect(screen.getByRole('heading', { name: 'Images for Zen Spin' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Next paddle' })).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('button', { name: 'Previous paddle' }))
    expect(screen.getByText('2 of 3')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search paddles'), { target: { value: 'acme' } })
    expect(screen.getByText('2 of 2')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Previous paddle' }))
    expect(screen.getByRole('heading', { name: 'Images for Acme Control' })).toBeTruthy()
  })
})
