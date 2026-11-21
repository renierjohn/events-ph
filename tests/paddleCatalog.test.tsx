// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { paddleSourceUrl, usePaddles } from '../src/data/paddles.ts'

const record = { id: 'sypik', brand: 'Sypik', model: 'Triton', originalPrice: 5700000, currency: 'VND', exchangeRateToPhp: .002481, pricePhp: 14141.7, specs: 'Carbon face', productReference: 'Catalog', sourceUrl: 'https://sypik.com' }
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('loads the public R2 catalog endpoint and preserves supplied PHP prices', async () => {
  const fetcher = vi.fn(async () => new Response(JSON.stringify([record])))
  vi.stubGlobal('fetch', fetcher)
  const { result } = renderHook(usePaddles)
  await waitFor(() => expect(result.current.paddles).toEqual([record]))
  expect(fetcher).toHaveBeenCalledWith('/paddle.json', expect.objectContaining({ signal: expect.any(AbortSignal) }))
})

test('invalid catalog data produces an error and retry loads a fresh response', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('[{"name":"Court"}]')).mockResolvedValueOnce(new Response(JSON.stringify([record]))))
  const { result } = renderHook(usePaddles)
  await waitFor(() => expect(result.current.error).toBe(true))
  expect(result.current.paddles).toBeNull()
  act(() => result.current.retry())
  await waitFor(() => expect(result.current.paddles).toEqual([record]))
  expect(result.current.error).toBe(false)
})

test('only HTTP and HTTPS manufacturer links are exposed', () => {
  expect(paddleSourceUrl('https://sypik.com')).toBe('https://sypik.com/')
  expect(paddleSourceUrl('javascript:alert(1)')).toBeNull()
  expect(paddleSourceUrl('https://user:secret@example.com')).toBeNull()
})
