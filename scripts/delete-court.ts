#!/usr/bin/env bun
/**
 *   bun run delete:court <slug> [--dry-run] [--local-only] [--yes]
 *   bun run delete:court --list
 *   bun run delete:court --restore <slug>     # allow re-scraping
 *
 * Deletes R2 objects + the local folder, drops it from index.json, re-uploads the published index,
 * and adds the slug/place id to scripts/deleted.json so it is never scraped again.
 */
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import type { Court, CourtIndexItem } from '../src/types/court.ts'
import { readIndex, writeIndex } from './lib/courtsIndex.ts'
import { addDeleted, loadDeleted, removeDeleted, saveDeleted } from './lib/deleted.ts'
import { deleteObjects, getObject, listKeys, putObject } from './lib/r2.ts'
import { buildRemoteIndex } from './lib/r2Plan.ts'
import { isValidSlug } from './lib/slug.ts'

const DIR = fileURLToPath(new URL('../public/courts', import.meta.url))

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'dry-run': { type: 'boolean', default: false },
    'local-only': { type: 'boolean', default: false },
    yes: { type: 'boolean', default: false },
    list: { type: 'boolean', default: false },
    restore: { type: 'string' },
  },
})

const deleted = loadDeleted()

if (values.list) {
  for (const x of deleted.items) console.log(`${x.slug}\t${x.placeId ?? ''}`)
  console.log(`${deleted.items.length} deleted`)
  process.exit(0)
}

if (values.restore) {
  removeDeleted(deleted, values.restore)
  saveDeleted(deleted)
  console.log(`restored ${values.restore}: it can be scraped again`)
  process.exit(0)
}

const slug = positionals[0]
if (!slug) {
  console.error('usage: bun run delete:court <slug> [--dry-run] [--local-only] [--yes] | --list | --restore <slug>')
  process.exit(1)
}

if (!isValidSlug(slug)) {
  console.error(`invalid slug: ${slug}`)
  process.exit(1)
}

const metaPath = join(DIR, slug, 'meta.json')
const meta: Court | null = existsSync(metaPath) ? (JSON.parse(readFileSync(metaPath, 'utf8')) as Court) : null
const remote = !values['local-only']
const keys = remote ? await listKeys(`courts/${slug}/`) : []

if (!existsSync(join(DIR, slug)) && !keys.length) {
  console.error(`no court "${slug}" locally${remote ? ' or on R2' : ''}`)
  process.exit(1)
}

console.log(`delete ${slug}${meta ? ` (${meta.name})` : ''}: ${keys.length} R2 object(s), local folder ${existsSync(join(DIR, slug)) ? 'yes' : 'no'}`)
if (values['dry-run']) process.exit(0)

if (!values.yes) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const ok = (await rl.question('Proceed? [y/N] ')).trim().toLowerCase() === 'y'
  rl.close()
  if (!ok) process.exit(1)
}

if (keys.length) await deleteObjects(keys)
rmSync(join(DIR, slug), { recursive: true, force: true })
const index: CourtIndexItem[] = readIndex(DIR).filter((x) => x.slug !== slug)
writeIndex(DIR, index)
addDeleted(deleted, slug, meta?.placeId ?? null)
saveDeleted(deleted)

if (remote) {
  const buf = await getObject('courts/index.json')
  const live = buf ? (JSON.parse(buf.toString()) as CourtIndexItem[]) : []
  await putObject('courts/index.json', JSON.stringify(buildRemoteIndex(live, [], [slug])), 'application/json')
}
console.log(`deleted ${slug}. Run \`bun run deploy\` to replace its prebuilt page with a redirect.`)
