#!/usr/bin/env bun
/** Upload paddle images before paddle.json and verify every remote object. --dry-run validates only.
 *  `pull` downloads R2 paddle.json (updated hourly by the worker cron) into public/paddle.json — run it before editing. */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { planPaddleUpload } from './lib/paddleUpload.ts'
import { publishObjects } from './lib/r2Publish.ts'
import { bucket, getObject } from './lib/r2.ts'

const FILE = fileURLToPath(new URL('../public/paddle.json', import.meta.url))
const { values, positionals } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false } }, allowPositionals: true })

async function main() {
  if (positionals[0] === 'pull') {
    const remote = await getObject('paddle.json')
    if (!remote) throw new Error(`No paddle.json in ${bucket()}`)
    const paddles: unknown = JSON.parse(remote.toString('utf8'))
    if (!Array.isArray(paddles)) throw new Error('R2 paddle.json is not an array')
    writeFileSync(FILE, JSON.stringify(paddles, null, 2) + '\n')
    console.log(`Pulled ${paddles.length} paddles from ${bucket()}/paddle.json into public/paddle.json`)
    return
  }
  const { paddles, objects } = planPaddleUpload(FILE)
  console.log(`${paddles.length} paddles and ${objects.length - 1} images validated. Target: ${bucket()}`)
  if (values['dry-run']) { console.log('Dry run: no remote changes.'); return }
  await publishObjects(objects)
  console.log(`Verified ${paddles.length} paddles and ${objects.length - 1} images in R2: ${bucket()}/paddle.json`)
}

main().catch((error: unknown) => { console.error((error as Error).message); process.exitCode = 1 })
