import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import type { CourtIndexItem } from '../src/types/court.ts'
import { mergeIndex, readIndex, writeIndex } from '../scripts/lib/courtsIndex.ts'

const item = (slug: string, name: string, rating: number | null = 4): CourtIndexItem => ({
  slug,
  name,
  rating,
  reviews: 10,
  city: 'Taguig',
  province: 'Metro Manila',
  coordinates: { lat: 14.5, lng: 121 },
  thumbnail: null,
  address: null,
})

describe('mergeIndex', () => {
  test('replaces by slug, no duplicates, sorted by name', () => {
    const out = mergeIndex([item('b', 'Bravo', 3), item('a', 'Alpha')], [item('b', 'Bravo', 5), item('c', 'Charlie')])
    expect(out.map((x) => x.slug)).toEqual(['a', 'b', 'c'])
    expect(out.find((x) => x.slug === 'b')?.rating).toBe(5)
  })
})

describe('read/writeIndex', () => {
  test('round-trips', () => {
    const dir = mkdtempSync(join(tmpdir(), 'courts-'))
    writeIndex(dir, [item('a', 'Alpha')])
    expect(readIndex(dir)).toEqual([item('a', 'Alpha')])
  })
  test('missing file gives []', () => {
    expect(readIndex(mkdtempSync(join(tmpdir(), 'courts-')))).toEqual([])
  })
})
