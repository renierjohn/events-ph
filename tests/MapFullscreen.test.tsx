// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { NearbyMap } from '../src/components/NearbyMap.tsx'

let root: HTMLDivElement
beforeEach(() => {
  // Keep tile loading deferred: these tests exercise the fullscreen controls.
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
  root = document.createElement('div')
  root.id = 'root'
  document.body.append(root)
  document.body.style.overflow = 'auto'
})
afterEach(() => { cleanup(); root.remove(); document.body.style.overflow = ''; vi.unstubAllGlobals() })

test('fullscreen map leaves the app layout, traps focus, and Escape restores the page', () => {
  render(<NearbyMap location={{ lat: 14, lng: 121 }} nearby={[]} radiusKm={5} highlight={null} fullscreen />, { container: root })
  fireEvent.click(screen.getByRole('button', { name: 'Enter full screen' }))
  const dialog = screen.getByRole('dialog', { name: 'Nearby courts map' })
  const close = screen.getByRole('button', { name: 'Exit full screen' })
  const reset = screen.getByRole('button', { name: /Reset/ })
  expect(root.contains(dialog)).toBe(false)
  expect(dialog.getAttribute('aria-modal')).toBe('true')
  expect(root.inert).toBe(true)
  expect(document.body.style.overflow).toBe('hidden')
  expect(document.activeElement).toBe(close)
  fireEvent.keyDown(window, { key: 'Tab' })
  expect(document.activeElement).toBe(reset)
  fireEvent.keyDown(window, { key: 'Tab', shiftKey: true })
  expect(document.activeElement).toBe(close)
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(root.inert).toBe(false)
  expect(document.body.style.overflow).toBe('auto')
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Enter full screen' }))
})

test('closing or unmounting fullscreen restores background interaction and scrolling', () => {
  const view = render(<NearbyMap location={{ lat: 14, lng: 121 }} nearby={[]} radiusKm={5} highlight={null} fullscreen />, { container: root })
  fireEvent.click(screen.getByRole('button', { name: 'Enter full screen' }))
  fireEvent.click(screen.getByRole('button', { name: 'Exit full screen' }))
  expect(root.inert).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Enter full screen' }))
  view.unmount()
  expect(root.inert).toBe(false)
  expect(document.body.style.overflow).toBe('auto')
})
