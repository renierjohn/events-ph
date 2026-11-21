// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { Gallery } from '../src/components/Gallery.tsx'
import { ShareBar } from '../src/components/ShareBar.tsx'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

test('photo dialog moves focus, provides navigation, and restores focus on Escape', async () => {
  render(<Gallery name="Test court" images={['a', 'b'].map(file => ({ file, src: `/${file}.webp`, source: '' }))} />)
  const trigger = screen.getByRole('button', { name: 'Enlarge photo' })
  trigger.focus()
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog')
  expect(dialog.getAttribute('aria-modal')).toBe('true')
  const close = screen.getByRole('button', { name: 'Close photos' })
  await waitFor(() => expect(document.activeElement).toBe(close))
  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }))
  expect(dialog.querySelector('img')?.getAttribute('src')).toBe('/b.webp')
  fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
  expect(dialog.contains(document.activeElement)).toBe(true)
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
})

test('copy failure is announced instead of producing an unhandled rejection', async () => {
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) } })
  render(<ShareBar url="https://example.com" title="Court" />)
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }))
  expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Could not copy. Copy the page address from your browser.')
})
