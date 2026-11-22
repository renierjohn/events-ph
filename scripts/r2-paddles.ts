#!/usr/bin/env bun
/** Upload paddle images before paddle.json and verify every remote object. --dry-run validates only. */
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { planPaddleUpload } from './lib/paddleUpload.ts'
import { publishObjects } from './lib/r2Publish.ts'
import { bucket } from './lib/r2.ts'

const FILE = fileURLToPath(new URL('../public/paddle.json', import.meta.url))
const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false } } })

async function main() {
  const { paddles, objects } = planPaddleUpload(FILE)
  console.log(`${paddles.length} paddles and ${objects.length - 1} images validated. Target: ${bucket()}`)
  if (values['dry-run']) { console.log('Dry run: no remote changes.'); return }
  await publishObjects(objects)
  console.log(`Verified ${paddles.length} paddles and ${objects.length - 1} images in R2: ${bucket()}/paddle.json`)
}

main().catch((error: unknown) => { console.error((error as Error).message); process.exitCode = 1 })
