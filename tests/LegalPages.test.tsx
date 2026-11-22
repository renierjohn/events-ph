// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test } from 'vitest'
import App from '../src/App.tsx'

afterEach(cleanup)

test.each([
  ['/privacy', 'Privacy Policy', 'Information We Collect'],
  ['/terms', 'Terms and Conditions', 'Use License'],
])('%s displays the policy, section navigation, and footer links', async (path, title, section) => {
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
  // The legal page is a lazy route chunk.
  expect(await screen.findByRole('heading', { level: 1, name: title })).toBeTruthy()
  expect(document.title).toBe(`${title} | Events PH`)
  const nav = screen.getByRole('navigation', { name: 'On this page' })
  const jump = within(nav).getByRole('link', { name: section })
  expect(document.getElementById(jump.getAttribute('href')!.slice(1))).toBeTruthy()
  const footer = screen.getByRole('navigation', { name: 'Footer navigation' })
  expect(within(footer).getByRole('link', { name: 'Privacy Policy' }).getAttribute('href')).toBe('/privacy')
  expect(within(footer).getByRole('link', { name: 'Terms and Conditions' }).getAttribute('href')).toBe('/terms')
})
