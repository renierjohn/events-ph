// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { CourtThumb } from '../src/components/CourtThumb.tsx'

afterEach(cleanup)

test('shows the photo, or the logo when missing or broken', () => {
  const { container, rerender } = render(<CourtThumb className="card-img" src="/courts/a/1.webp" width={400} height={250} />)
  const photo = container.querySelector('img')!
  expect(photo.getAttribute('src')).toBe('/courts/a/1.webp')
  fireEvent.error(photo)
  expect(container.querySelector('.card-img-empty img')?.getAttribute('src')).toBe('/logo.png')
  rerender(<CourtThumb className="card-img" src={null} width={400} height={250} />)
  expect(container.querySelector('.card-img-empty img')?.getAttribute('src')).toBe('/logo.png')
  rerender(<CourtThumb className="card-img" src="/courts/b/2.webp" width={400} height={250} />)
  expect(container.querySelector('img')?.getAttribute('src')).toBe('/courts/b/2.webp')
})
