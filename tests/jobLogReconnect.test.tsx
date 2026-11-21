// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { useJobLog } from '../src/debug/api.ts'

test('a dropped upload stream reconnects and still receives the completion event', () => {
  class FakeEventSource {
    static instances: FakeEventSource[] = []
    onopen: (() => void) | null = null
    onerror: (() => void) | null = null
    onmessage: ((event: MessageEvent) => void) | null = null
    close = vi.fn()
    listeners = new Map<string, (event: MessageEvent) => void>()
    constructor() { FakeEventSource.instances.push(this) }
    addEventListener(name: string, handler: (event: MessageEvent) => void) { this.listeners.set(name, handler) }
  }
  vi.stubGlobal('EventSource', FakeEventSource)
  const finished = vi.fn()
  const { result } = renderHook(() => useJobLog('paddle-upload-1', finished))
  const stream = FakeEventSource.instances[0]
  act(() => stream.onerror?.())
  expect(stream!.close).not.toHaveBeenCalled()
  expect(result.current.status).toBe('reconnecting')
  act(() => stream.onopen?.())
  expect(result.current.status).toBe('running')
  act(() => stream.listeners.get('end')?.(new MessageEvent('end', { data: 'done' })))
  expect(finished).toHaveBeenCalledWith('done')
  expect(result.current.status).toBe('done')
  expect(stream!.close).toHaveBeenCalledOnce()
})

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
