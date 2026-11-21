import { describe, expect, test } from 'vitest'
import { addImage, applyPatch, isPhotoFile, removeImage, reorderImages, replaceImage } from '../scripts/lib/devCourts.ts'
import { makeCourt } from './fixtures/court.ts'

const img = (file: string) => ({ file, src: `/courts/bgc-hub/${file}`, source: '' })
const three = () =>
  makeCourt({
    images: [img('aaaaaaaaaa.webp'), img('bbbbbbbbbb.webp'), img('cccccccccc.webp')],
    thumbnail: '/courts/bgc-hub/aaaaaaaaaa.webp',
    r2: { complete: true, files: { 'aaaaaaaaaa.webp': { key: 'courts/bgc-hub/aaaaaaaaaa.webp', bytes: 1 } } },
  })

describe('applyPatch', () => {
  test('empty optional becomes null and unpublishes', () => {
    const c = applyPatch(makeCourt({ r2: { complete: true, files: {} } }), { phone: '  ' })
    expect(c.phone).toBeNull()
    expect(c.r2.complete).toBe(false)
  })
  test('required name', () => expect(() => applyPatch(makeCourt(), { name: '' })).toThrow())
  test('unsafe website dropped', () => expect(applyPatch(makeCourt(), { website: 'javascript:x' }).website).toBeNull())
})

describe('images', () => {
  test('removing cover promotes next', () => {
    const c = removeImage(three(), 'aaaaaaaaaa.webp')
    expect(c.thumbnail).toBe('/courts/bgc-hub/bbbbbbbbbb.webp')
    expect(c.r2.removed).toEqual(['courts/bgc-hub/aaaaaaaaaa.webp'])
    expect(c.r2.complete).toBe(false)
  })
  test('removing last image nulls thumbnail', () => {
    const c = removeImage(makeCourt({ images: [img('aaaaaaaaaa.webp')] }), 'aaaaaaaaaa.webp')
    expect(c.thumbnail).toBeNull()
  })
  test('replace keeps position and queues R2 removal', () => {
    const c = replaceImage(three(), 'aaaaaaaaaa.webp', 'dddddddddd.webp')
    expect(c.images.map((i) => i.file)).toEqual(['dddddddddd.webp', 'bbbbbbbbbb.webp', 'cccccccccc.webp'])
    expect(c.thumbnail).toBe('/courts/bgc-hub/dddddddddd.webp')
    expect(c.r2.removed).toEqual(['courts/bgc-hub/aaaaaaaaaa.webp'])
  })
  test('add skips duplicates', () => {
    expect(addImage(three(), 'aaaaaaaaaa.webp', '').images).toHaveLength(3)
    expect(addImage(three(), 'eeeeeeeeee.webp', '').images).toHaveLength(4)
  })
  test('reorder requires permutation', () => {
    expect(() => reorderImages(three(), ['aaaaaaaaaa.webp'])).toThrow()
    const c = reorderImages(three(), ['cccccccccc.webp', 'aaaaaaaaaa.webp', 'bbbbbbbbbb.webp'])
    expect(c.thumbnail).toBe('/courts/bgc-hub/cccccccccc.webp')
  })
  test('isPhotoFile', () => {
    expect(isPhotoFile('../x')).toBe(false)
    expect(isPhotoFile('a/b.webp')).toBe(false)
    expect(isPhotoFile('e9214216fa.webp')).toBe(true)
    expect(isPhotoFile('1.webp')).toBe(true)
  })
})
