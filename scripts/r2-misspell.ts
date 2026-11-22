#!/usr/bin/env bun
/** bun run r2:misspell [--dry-run] — validate public/misspell.json and publish it to R2 as misspell.json. */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { readMisspellings } from './lib/misspell.ts'
import { publishObjects } from './lib/r2Publish.ts'
import { bucket } from './lib/r2.ts'

const FILE = fileURLToPath(new URL('../public/misspell.json', import.meta.url))
const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false } } })

async function main() {
  if (!existsSync(FILE)) throw new Error('public/misspell.json is missing; refusing to replace remote data')
  const entries = readMisspellings(FILE)
  console.log(`${entries.length} misspellings validated. Target: ${bucket()}`)
  if (values['dry-run']) { console.log('Dry run: no remote changes.'); return }
  await publishObjects([{ key: 'misspell.json', body: Buffer.from(JSON.stringify(entries, null, 2) + '\n'), contentType: 'application/json; charset=utf-8' }])
  console.log(`Verified ${entries.length} misspellings in R2: ${bucket()}/misspell.json`)
}

main().catch((error: unknown) => { console.error((error as Error).message); process.exitCode = 1 })
