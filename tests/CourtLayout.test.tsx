// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, test } from 'vitest'
import { Gallery } from '../src/components/Gallery.tsx'
import { NearbyCard } from '../src/components/NearbyCard.tsx'
import { ShareBar } from '../src/components/ShareBar.tsx'
import { shareLinks } from '../src/data/share.ts'
import { makeCourt } from './fixtures/court.ts'
import { toIndexItem } from '../scripts/lib/courtsIndex.ts'

afterEach(cleanup)
const img = (f: string) => ({ file: f, src: `/courts/bgc-hub/${f}`, source: '' })

describe('shareLinks', () => {
  const l = shareLinks('https://events-ph.com/courts/bgc-hub', 'BGC Hub')
  test('encodes the canonical URL', () => {
    expect(l.facebook).toBe('https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fevents-ph.com%2Fcourts%2Fbgc-hub')
    expect(l.x).toContain('url=https%3A%2F%2Fevents-ph.com%2Fcourts%2Fbgc-hub')
    expect(l.x).toContain('text=BGC%20Hub')
    expect(l.whatsapp).toBe('https://wa.me/?text=BGC%20Hub%20https%3A%2F%2Fevents-ph.com%2Fcourts%2Fbgc-hub')
    expect(l.messenger).toBe('fb-messenger://share/?link=https%3A%2F%2Fevents-ph.com%2Fcourts%2Fbgc-hub')
  })
  test('renders the five share actions', () => {
    render(<ShareBar url="https://events-ph.com/courts/bgc-hub" title="BGC Hub" />)
    for (const n of ['Facebook', 'Messenger', 'X', 'WhatsApp', 'Copy link']) expect(screen.getByText(n)).toBeTruthy()
  })
})

describe('Gallery', () => {
  test('thumbnail click swaps the main photo', () => {
    render(<Gallery images={[img('a.webp'), img('b.webp')]} name="BGC" />)
    const main = () => screen.getByTestId('gallery-main').getAttribute('src')
    expect(main()).toBe('/courts/bgc-hub/a.webp')
    fireEvent.click(screen.getByRole('button', { name: 'Show photo 2' }))
    expect(main()).toBe('/courts/bgc-hub/b.webp')
  })
  test('no thumbnails for a single photo; nothing for none', () => {
    const { container, rerender } = render(<Gallery images={[img('a.webp')]} name="BGC" />)
    expect(screen.queryByRole('button', { name: /Show photo/ })).toBeNull()
    rerender(<Gallery images={[]} name="BGC" />)
    expect(container.innerHTML).toBe('')
  })
})

test('NearbyCard has Visit and Directions', () => {
  render(
    <MemoryRouter>
      <NearbyCard court={toIndexItem(makeCourt())} />
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: 'Visit' }).getAttribute('href')).toBe('/courts/bgc-hub')
  expect(screen.getByRole('link', { name: 'Directions' }).getAttribute('href')).toContain('destination=14.55,121.05')
})
