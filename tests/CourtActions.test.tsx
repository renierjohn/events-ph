// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { CourtActions } from '../src/components/CourtActions.tsx'
import { makeCourt } from './fixtures/court.ts'

afterEach(cleanup)

test('only Directions when phone and website are missing', () => {
  render(<CourtActions court={makeCourt({ phone: null, website: null })} />)
  expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Directions'])
})

test('Facebook label and tel link', () => {
  render(<CourtActions court={makeCourt()} />)
  expect(screen.getByRole('link', { name: 'Facebook' }).getAttribute('href')).toBe('https://facebook.com/bgchub')
  expect(screen.getByRole('link', { name: 'Call' }).getAttribute('href')).toBe('tel:09170000000')
})
