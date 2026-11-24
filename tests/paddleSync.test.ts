import { expect, test } from 'vitest'
import { compareWithR2 } from '../src/debug/paddleSync.ts'
import type { Paddle } from '../src/types/paddle.ts'

const base = { brand: 'B', model: 'M', originalPrice: 1, currency: 'USD', exchangeRateToPhp: 58, pricePhp: 58, specs: '', productReference: '', sourceUrl: '' }
const img = (id: string) => ({ file: 'aabbccddee.webp', src: `/paddles/${id}/aabbccddee.webp`, sourceUrl: '' })

test('classifies paddles as synced, changed, new, deleted, and flags images missing from R2', () => {
  const local: Paddle[] = [
    { id: 'a', ...base, image: img('a') },
    { id: 'b', ...base, pricePhp: 70 },
    { id: 'c', ...base, image: img('c') },
  ]
  const remote: Paddle[] = [{ id: 'a', ...base, image: img('a') }, { id: 'b', ...base }, { id: 'gone', ...base }]
  const report = compareWithR2(local, { remote, imageKeys: ['paddles/a/aabbccddee.webp'], checkedAt: '' })
  expect(report.byId.get('a')).toEqual({ state: 'synced', diffs: [], imageMissing: false })
  expect(report.byId.get('b')).toEqual({ state: 'changed', diffs: [{ field: 'pricePhp', remote: '58', local: '70' }], imageMissing: false })
  expect(report.byId.get('c')).toMatchObject({ state: 'new', imageMissing: true })
  expect(report.deleted.map(p => p.id)).toEqual(['gone'])
  expect(report.counts).toEqual({ synced: 1, changed: 1, new: 1, deleted: 1, imageMissing: 1 })
})

test('everything is new when R2 has no catalog', () => {
  const report = compareWithR2([{ id: 'a', ...base }], { remote: null, imageKeys: [], checkedAt: '' })
  expect(report.byId.get('a')?.state).toBe('new')
})
