#!/usr/bin/env bun
/** bun run paddles:summary
 *  Strips public/paddle.json down to { id, specs } for the paddle-compare model and writes public/paddle-summary.json.
 *  Local only; nothing is uploaded.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPaddles } from './lib/paddles.ts'

const CATALOG = fileURLToPath(new URL('../public/paddle.json', import.meta.url))
const OUT = fileURLToPath(new URL('../public/paddle-summary.json', import.meta.url))

const summary = readPaddles(CATALOG).map(({ id, specs }) => ({ id, specs }))
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, `${JSON.stringify(summary, null, 2)}\n`)
console.log(`Wrote ${summary.length} paddles (${summary.filter(p => !p.specs.trim()).length} without specs) to public/paddle-summary.json`)
