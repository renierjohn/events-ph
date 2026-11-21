#!/usr/bin/env bun
/** bun run seo:audit — audits dist/ (run `bun run build` first). Exits 1 if any page has an error. */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { auditDist } from './lib/seo-audit.ts'

const DIST = fileURLToPath(new URL('../dist', import.meta.url))
if (!existsSync(`${DIST}/index.html`)) {
  console.error('✗ dist/ not found. Run `bun run build` first.')
  process.exit(1)
}
const pages = auditDist(DIST)
let errors = 0
for (const p of pages) {
  const path = p.url.replace(/^https?:\/\/[^/]+/, '') || '/'
  if (!p.issues.length) {
    console.log(`✓ ${path}`)
    continue
  }
  console.log(`${p.issues.some((i) => i.level === 'error') ? '✗' : '!'} ${path}`)
  for (const i of p.issues) {
    if (i.level === 'error') errors++
    console.log(`    ${i.level.padEnd(5)} ${i.code.padEnd(18)} ${i.msg}`)
  }
}
console.log(`\n${pages.length} pages, ${errors} error(s)`)
process.exit(errors ? 1 : 0)
