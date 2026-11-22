#!/usr/bin/env bun
/** bun run paddles:import [--input raw.json]
 *  Converts a raw catalog ({ brand_images, paddles }) into public/paddle.json and imports every brand image
 *  into public/paddles/brand-<slug>/. The raw input is kept in data/paddle-catalog.raw.json for re-runs.
 *  Saves locally only; publish with `bun run r2:paddles`.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { convertRawPaddleCatalog } from './lib/paddleCatalog.ts'
import { downloadPaddleImage, importBrandImage } from './lib/paddleImages.ts'
import { isRawPaddleCatalog, writePaddles } from './lib/paddles.ts'

const CATALOG = fileURLToPath(new URL('../public/paddle.json', import.meta.url))
const RAW = fileURLToPath(new URL('../data/paddle-catalog.raw.json', import.meta.url))
const { values } = parseArgs({ options: { input: { type: 'string' } } })

async function main() {
  const candidates = values.input ? [values.input] : [CATALOG, RAW]
  const input = candidates.find(path => existsSync(path) && isRawPaddleCatalog(JSON.parse(readFileSync(path, 'utf8'))))
  if (!input) throw new Error(values.input ? `${values.input} is not a raw catalog (brand_images + paddles)` : 'No raw catalog found in public/paddle.json or data/paddle-catalog.raw.json')
  const { paddles, brandImages } = convertRawPaddleCatalog(JSON.parse(readFileSync(input, 'utf8')))
  if (input !== RAW) { mkdirSync(dirname(RAW), { recursive: true }); copyFileSync(input, RAW) }
  writePaddles(CATALOG, paddles)
  console.log(`Converted ${paddles.length} paddles from ${input}`)
  let failed = 0
  for (const source of brandImages) {
    if (!source.imageUrl) { console.log(`- ${source.brand}: no brand image in catalog, skipped`); continue }
    try {
      const updated = await importBrandImage(CATALOG, source.brand, await downloadPaddleImage(source.imageUrl), source.imageUrl, source.pageUrl || undefined, true)
      const image = updated.find(p => p.brand === source.brand)?.image
      console.log(`✓ ${source.brand}: ${image?.src} (${updated.filter(p => p.brand === source.brand).length} paddles)`)
    } catch (error) {
      failed++
      console.log(`✗ ${source.brand}: ${(error as Error).message}`)
    }
  }
  console.log(`Done. ${failed ? `${failed} brand image(s) failed; set them in /debug/paddle. ` : ''}Upload to R2 to publish.`)
}

main().catch((error: unknown) => { console.error((error as Error).message); process.exitCode = 1 })
