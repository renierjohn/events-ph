import { describe, expect, test } from 'vitest'
import { courtPage } from '../seo-body.ts'
import { isPublishable } from '../vite-plugin-generate-court-pages.ts'
import { buildRemoteIndex, staleLocalSlugs } from '../scripts/lib/r2Plan.ts'
import { isValidSlug } from '../scripts/lib/slug.ts'
import { photoFileName, safeUrl } from '../scripts/lib/maps.ts'
import { toIndexItem } from '../scripts/lib/courtsIndex.ts'
import { makeCourt } from './fixtures/court.ts'

const TEMPLATE =
  '<!doctype html><html><head><title>x</title><script type="module" src="/a.js"></script></head><body><div id="root"></div></body></html>'

test("renderPage keeps $' and $& literal", () => {
  const html = courtPage(TEMPLATE, makeCourt({ name: "Court $'s $& Place" }))
  expect(html.match(/<\/head>/g)).toHaveLength(1)
  expect(html.match(/src="\/a\.js"/g)).toHaveLength(1)
  expect(html).toContain("Court $'s $&amp; Place")
})

describe('buildRemoteIndex', () => {
  const remote = [toIndexItem(makeCourt({ slug: 'x', name: 'X' })), toIndexItem(makeCourt({ slug: 'old', name: 'Old' }))]
  test('keeps remote courts this machine does not have', () => {
    const out = buildRemoteIndex(remote, [toIndexItem(makeCourt({ slug: 'y', name: 'Y' }))], [])
    expect(out.map((x) => x.slug)).toEqual(['old', 'x', 'y'])
  })
  test('drops removed slugs and replaces local ones', () => {
    const out = buildRemoteIndex(remote, [toIndexItem(makeCourt({ slug: 'x', name: 'X', rating: 1 }))], ['old'])
    expect(out).toHaveLength(1)
    expect(out[0].rating).toBe(1)
  })
})

test('staleLocalSlugs: published locally but gone from R2', () => {
  const local = [makeCourt({ slug: 'a', r2: { complete: true, files: {} } }), makeCourt({ slug: 'b', r2: { complete: false, files: {} } })]
  expect(staleLocalSlugs(local, new Set<string>())).toEqual(['a'])
  expect(staleLocalSlugs(local, new Set(['a']))).toEqual([])
})

test('isPublishable skips deleted slugs and place ids', () => {
  const c = makeCourt({ r2: { complete: true, files: {} } })
  expect(isPublishable(c, { items: [] })).toBe(true)
  expect(isPublishable(c, { items: [{ slug: 'bgc-hub', placeId: null }] })).toBe(false)
  expect(isPublishable(c, { items: [{ slug: 'other', placeId: 'ChIJbgc' }] })).toBe(false)
  expect(isPublishable(makeCourt(), { items: [] })).toBe(false)
})

test('isValidSlug rejects traversal and junk', () => {
  expect(isValidSlug('bgc-hub')).toBe(true)
  for (const s of ['..', '.', '', 'a/b', '../x', '-x', 'A']) expect(isValidSlug(s)).toBe(false)
})

test('safeUrl keeps only http(s)', () => {
  expect(safeUrl('https://x.ph/')).toBe('https://x.ph/')
  expect(safeUrl('javascript:alert(1)')).toBeNull()
  expect(safeUrl(null)).toBeNull()
})

test('photoFileName is content-addressed', () => {
  const a = photoFileName(Buffer.from('a'))
  expect(a).toMatch(/^[0-9a-f]{10}\.webp$/)
  expect(photoFileName(Buffer.from('a'))).toBe(a)
  expect(photoFileName(Buffer.from('b'))).not.toBe(a)
})

test('isPublishable includes pending courts only when asked', () => {
  const pending = makeCourt()
  expect(isPublishable(pending, { items: [] })).toBe(false)
  expect(isPublishable(pending, { items: [] }, true)).toBe(true)
  expect(isPublishable(pending, { items: [{ slug: 'bgc-hub', placeId: null }] }, true)).toBe(false)
})
