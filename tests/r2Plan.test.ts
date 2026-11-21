import { describe, expect, test } from 'vitest'
import { planUpload, shouldPullOverwrite } from '../scripts/lib/r2Plan.ts'
import { makeCourt } from './fixtures/court.ts'

const files = [
  { file: '1.webp', bytes: 100 },
  { file: '2.webp', bytes: 200 },
]

describe('planUpload', () => {
  test('uploads everything when nothing is on R2', () => {
    expect(planUpload(makeCourt(), files)).toEqual({ put: ['1.webp', '2.webp', 'meta.json'], remove: [] })
  })
  test('only meta.json when bytes match', () => {
    const c = makeCourt({
      r2: {
        complete: false,
        files: {
          '1.webp': { key: 'courts/bgc-hub/1.webp', bytes: 100 },
          '2.webp': { key: 'courts/bgc-hub/2.webp', bytes: 200 },
        },
      },
    })
    expect(planUpload(c, files).put).toEqual(['meta.json'])
  })
  test('removes keys listed in r2.removed', () => {
    const c = makeCourt({ r2: { complete: false, files: {}, removed: ['courts/x/2.webp'] } })
    expect(planUpload(c, files).remove).toEqual(['courts/x/2.webp'])
  })
})

describe('shouldPullOverwrite', () => {
  const remote = makeCourt({ r2: { complete: true, files: {} } })
  test('keeps unpublished local edits', () => {
    expect(shouldPullOverwrite(makeCourt({ r2: { complete: false, files: {} } }), remote)).toBe(false)
  })
  test('writes when local missing', () => expect(shouldPullOverwrite(null, remote)).toBe(true))
  test('overwrites published local copy', () =>
    expect(shouldPullOverwrite(makeCourt({ r2: { complete: true, files: {} } }), remote)).toBe(true))
})
