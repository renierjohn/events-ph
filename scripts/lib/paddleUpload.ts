import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Paddle } from '../../src/types/paddle.ts'
import { readPaddles } from './paddles.ts'

export type PaddleUploadObject = { key: string; body: Buffer; contentType: string }

export function planPaddleUpload(path: string): { paddles: Paddle[]; objects: PaddleUploadObject[] } {
  if (!existsSync(path)) throw new Error('Paddle catalog is missing; refusing to replace remote data')
  const paddles = readPaddles(path)
  const objects: PaddleUploadObject[] = []
  const seen = new Set<string>()
  for (const paddle of paddles) {
    if (!paddle.image) continue
    const key = paddle.image.src.slice(1)
    if (seen.has(key)) continue
    const file = join(dirname(path), key)
    if (!existsSync(file)) throw new Error(`Image file is missing: ${key}. Restore it or remove the image before uploading.`)
    objects.push({ key, body: readFileSync(file), contentType: 'image/webp' })
    seen.add(key)
  }
  // Publish the catalog only after every image has uploaded and verified successfully.
  objects.push({ key: 'paddle.json', body: Buffer.from(JSON.stringify(paddles, null, 2) + '\n'), contentType: 'application/json; charset=utf-8' })
  return { paddles, objects }
}
