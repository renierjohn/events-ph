import { expect, test } from 'vitest'
import { addDeleted, isDeleted, removeDeleted, type Deleted } from '../scripts/lib/deleted.ts'

test('matches by slug or placeId and can be restored', () => {
  const d: Deleted = { items: [] }
  addDeleted(d, 'bgc-hub', 'ChIJx')
  expect(isDeleted(d, { slug: 'bgc-hub', placeId: 'other' })).toBe(true)
  expect(isDeleted(d, { slug: 'other', placeId: 'ChIJx' })).toBe(true)
  expect(isDeleted(d, { slug: 'nope', placeId: 'nope' })).toBe(false)
  removeDeleted(d, 'bgc-hub')
  expect(isDeleted(d, { slug: 'bgc-hub', placeId: 'ChIJx' })).toBe(false)
})
