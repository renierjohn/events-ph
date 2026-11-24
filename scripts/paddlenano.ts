#!/usr/bin/env bun
/** bun run paddles:compare <id> <id> [...] | <id> | --top <metric> [n]
 *  CLI for the paddle nano model (src/data/paddlenano.js) over public/paddle-summary.json.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createModel, METRICS, type PaddleRating } from '../src/data/paddlenano.js'

const SUMMARY = fileURLToPath(new URL('../public/paddle-summary.json', import.meta.url))
const model = createModel(JSON.parse(readFileSync(SUMMARY, 'utf8')))
const KEYS = Object.keys(METRICS) as (keyof typeof METRICS)[]
const args = process.argv.slice(2)
const row = (p: PaddleRating) => `${p.id.padEnd(48).slice(0, 48)} ${KEYS.map(k => String(p.scores[k]).padStart(5)).join('')}  ${p.style.padEnd(9)} conf ${p.confidence}`
const head = `${'paddle'.padEnd(48)} ${['power', 'pop', 'ctrl', 'hand', 'spin', 'forg'].map(h => h.padStart(5)).join('')}`

if (args[0] === '--top') {
  console.log(head)
  for (const p of model.top(args[1] as keyof typeof METRICS, Number(args[2] ?? 10))) console.log(row(p))
} else if (args.length >= 2) {
  const res = model.compare(...args)
  console.log(head)
  for (const p of res.paddles) console.log(row(p))
  console.log()
  for (const p of res.paddles) {
    const m = p.measures
    const est = (e: boolean) => (e ? '*' : '')
    console.log(`${p.id}: SW ${m.swingweight.value}${est(m.swingweight.estimated)} | TW ${m.twistweight.value}${est(m.twistweight.estimated)} | ~${m.rpm.value} RPM${est(m.rpm.estimated)} | grit durability ${m.spinDurability}`)
  }
  console.log('(* = estimated)\n')
  for (const line of res.summary) console.log(line)
} else if (args.length === 1) {
  console.log(JSON.stringify(model.rate(args[0]), null, 2))
} else {
  console.log('Usage: bun run paddles:compare <id> <id> [...] | <id> | --top <metric> [n]')
  console.log(`Metrics: ${KEYS.join(', ')}`)
}
