#!/usr/bin/env bun
/** bun run scrape:paddle-images "Sypik Triton 5 Pro Ultimate" [--max 8] [--out results.json]
 *  bun run scrape:paddle-images --id <paddle-id> [--save-first]
 *  Google verification is reported, never bypassed. Imports save locally; R2 publishing is separate.
 */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { defaultPaddleImageQuery, searchGooglePaddleImages } from './lib/googlePaddleImages.ts'
import { downloadPaddleImage, importPaddleImage } from './lib/paddleImages.ts'
import { readPaddles } from './lib/paddles.ts'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { max: { type: 'string', default: '8' }, id: { type: 'string' }, out: { type: 'string' }, 'save-first': { type: 'boolean', default: false } } })
const catalog = fileURLToPath(new URL('../public/paddle.json', import.meta.url))

async function main() {
  const max = Number(values.max)
  if (!Number.isInteger(max) || max < 1 || max > 12) throw new Error('--max must be between 1 and 12')
  const paddle = values.id ? readPaddles(catalog).find(p => p.id === values.id) : undefined
  if (values.id && !paddle) throw new Error('Paddle not found')
  if (values['save-first'] && !paddle) throw new Error('--save-first requires --id')
  const query = positionals.join(' ').trim() || (paddle ? defaultPaddleImageQuery(paddle) : '')
  if (!query) throw new Error('Provide a query or --id. Example: bun run scrape:paddle-images "Sypik Triton 5 Pro Ultimate"')
  const results = await searchGooglePaddleImages(query, max)
  const json = JSON.stringify({ query, provider: 'google', results }, null, 2) + '\n'
  if (values.out) writeFileSync(values.out, json)
  else console.log(json)
  if (values['save-first'] && paddle && results[0]) {
    const image = results[0]
    const saved = await importPaddleImage(catalog, paddle.id, await downloadPaddleImage(image.imageUrl), image.imageUrl, image.pageUrl)
    console.log(`Saved ${saved.image?.src}. Upload to R2 to publish.`)
  }
}

main().catch((error: unknown) => { console.error((error as Error).message); process.exitCode = 1 })
