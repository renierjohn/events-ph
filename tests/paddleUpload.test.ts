import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { planPaddleUpload } from '../scripts/lib/paddleUpload.ts'
import type { Paddle } from '../src/types/paddle.ts'

const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })
const fixture = () => {
  const dir = mkdtempSync(join(tmpdir(), 'paddle-upload-')); dirs.push(dir)
  const paddle: Paddle = { id: 'test', brand: 'Test', model: 'Alpha', originalPrice: 1, currency: 'USD', exchangeRateToPhp: 1, pricePhp: 23.45, specs: '', productReference: '', sourceUrl: '', image: { file: 'aabbccddee.webp', src: '/paddles/test/aabbccddee.webp', sourceUrl: '' } }
  const path = join(dir, 'paddle.json'); writeFileSync(path, JSON.stringify([paddle]))
  return { dir, path }
}

test('image objects precede the catalog snapshot so it never publishes missing images', () => {
  const { dir, path } = fixture(); mkdirSync(join(dir, 'paddles/test'), { recursive: true }); writeFileSync(join(dir, 'paddles/test/aabbccddee.webp'), 'image bytes')
  const { paddles, objects } = planPaddleUpload(path)
  expect(objects.map(object => object.key)).toEqual(['paddles/test/aabbccddee.webp', 'paddle.json'])
  expect(objects[0].contentType).toBe('image/webp')
  expect(JSON.parse(objects[1].body.toString())[0]).toEqual(paddles[0])
  expect(paddles[0].pricePhp).toBe(23.45)
})

test('missing local assets prevent publishing a catalog with broken images', () => {
  expect(() => planPaddleUpload(fixture().path)).toThrow('Image file is missing')
})

test('a missing catalog cannot silently replace the remote data with an empty array', () => {
  expect(() => planPaddleUpload('/tmp/nonexistent-paddle-catalog-4d14347.json')).toThrow('catalog is missing')
})
