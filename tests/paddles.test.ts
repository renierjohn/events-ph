import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { addPaddle, editPaddle, removePaddle, readPaddles, setPaddleImage, validatePaddleInput } from '../scripts/lib/paddles.ts'
import type { Paddle, PaddleInput } from '../src/types/paddle.ts'

const input: PaddleInput = { brand: 'Test', model: 'Alpha', originalPrice: 99.99, currency: 'USD', exchangeRateToPhp: 64.018, pricePhp: 12.34, specs: 'Carbon face', productReference: 'Catalog', sourceUrl: 'https://example.com' }
const dirs: string[] = []
const file = () => { const dir = mkdtempSync(join(tmpdir(), 'events-paddles-')); dirs.push(dir); const path = join(dir, 'paddle.json'); writeFileSync(path, '[]\n'); return path }
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

test('catalog preserves all 101 supplied records and original numeric values', () => {
  const paddles = readPaddles('public/paddle.json')
  expect(paddles).toHaveLength(101)
  expect(new Set(paddles.map(p => p.brand)).size).toBe(11)
  expect(new Set(paddles.map(p => p.id)).size).toBe(101)
  expect(paddles[0]).toMatchObject({ originalPrice: 5700000, exchangeRateToPhp: .002481, pricePhp: 14141.7, sourceUrl: 'https://sypik.com' })
  expect(paddles.find(p => p.model === 'Vợt Pickleball Kamito Radiant')?.specs).toContain('Length: 16.5"')
  expect(paddles.at(-1)?.pricePhp).toBe(9602.06)
})

test('add, edit and delete persist while preserving IDs and the supplied PHP price', () => {
  const path = file()
  const created = addPaddle(path, input)
  expect(created.id).toBeTruthy()
  const edited = editPaddle(path, created.id, { ...input, model: 'Edited Alpha' })
  expect(edited).toMatchObject({ id: created.id, model: 'Edited Alpha', pricePhp: 12.34 })
  expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual([edited])
  expect(removePaddle(path, created.id)).toBe(created.id)
  expect(readPaddles(path)).toEqual([])
  expect(() => removePaddle(path, created.id)).toThrow('not found')
})

test.each([
  { originalPrice: -1 }, { originalPrice: NaN }, { exchangeRateToPhp: 0 }, { pricePhp: Infinity },
  { brand: '' }, { model: ' ' }, { currency: 'US' }, { sourceUrl: 'javascript:alert(1)' }, { id: 'overwrite' },
])('invalid input is rejected without modifying the catalog: %j', (invalid) => {
  const path = file()
  expect(() => addPaddle(path, { ...input, ...invalid })).toThrow()
  expect(readFileSync(path, 'utf8')).toBe('[]\n')
})

test('normalizes currency and whitespace, allows missing reference details', () => {
  expect(validatePaddleInput({ ...input, brand: ' Test ', currency: 'usd', specs: '', productReference: '', sourceUrl: '' })).toMatchObject({ brand: 'Test', currency: 'USD', sourceUrl: '' })
})

test('duplicate brand/model and edits to unknown records are rejected', () => {
  const path = file()
  addPaddle(path, input)
  expect(() => addPaddle(path, { ...input, brand: 'test', model: 'ALPHA' })).toThrow('already exists')
  expect(() => editPaddle(path, 'not-real', input)).toThrow('not found')
  expect(readPaddles(path)).toHaveLength(1)
})

test('corrupt data is not silently replaced by a new entry', () => {
  const path = file()
  writeFileSync(path, '{broken')
  expect(() => addPaddle(path, input)).toThrow('Invalid paddle catalog')
  expect(readFileSync(path, 'utf8')).toBe('{broken')
})

test('duplicate catalog IDs are rejected before publishing', () => {
  const path = file()
  const p: Paddle = { ...input, id: 'same' }
  writeFileSync(path, JSON.stringify([p, { ...p, model: 'Other' }]))
  expect(() => readPaddles(path)).toThrow('Invalid paddle catalog')
})

test('image metadata survives ordinary edits and can be removed independently', () => {
  const path = file()
  const created = addPaddle(path, input)
  const image = { file: 'aabbccddee.webp', src: `/paddles/${created.id}/aabbccddee.webp`, sourceUrl: 'https://example.com/paddle.png', pageUrl: 'https://example.com/product' }
  expect(setPaddleImage(path, created.id, image).image).toEqual(image)
  expect(editPaddle(path, created.id, { ...input, model: 'Changed' }).image).toEqual(image)
  expect(setPaddleImage(path, created.id, null).image).toBeUndefined()
  expect(readPaddles(path)[0].pricePhp).toBe(12.34)
})

test('image metadata cannot escape the paddle asset directory', () => {
  const path = file()
  const created = addPaddle(path, input)
  expect(() => setPaddleImage(path, created.id, { file: '../secret.webp', src: '/other/secret.webp', sourceUrl: '' })).toThrow()
  expect(readPaddles(path)[0].image).toBeUndefined()
})
