#!/usr/bin/env bun
/**
 *   bun run r2:courts status
 *   bun run r2:courts upload [slug ...] [--dry-run] [--concurrency 4]
 *   bun run r2:courts clear <slug ...> | --all
 *   bun run r2:courts pull            # R2 index.json + meta.json files → public/courts (no photos)
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import type { Court, CourtIndexItem } from '../src/types/court.ts'
import { mergeIndex, readIndex, toIndexItem, writeIndex } from './lib/courtsIndex.ts'
import { deleteObjects, getObject, listKeys, putObject } from './lib/r2.ts'
import { buildRemoteIndex, planUpload, shouldPullOverwrite, staleLocalSlugs } from './lib/r2Plan.ts'

const DIR = fileURLToPath(new URL('../public/courts', import.meta.url))

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'dry-run': { type: 'boolean', default: false },
    concurrency: { type: 'string', default: '4' },
    all: { type: 'boolean', default: false },
  },
})
const [cmd, ...slugs] = positionals
const dry = values['dry-run']

const metaPath = (slug: string) => join(DIR, slug, 'meta.json')
const readMeta = (slug: string): Court | null =>
  existsSync(metaPath(slug)) ? (JSON.parse(readFileSync(metaPath(slug), 'utf8')) as Court) : null
const writeMeta = (c: Court) => writeFileSync(metaPath(c.slug), JSON.stringify(c, null, 2) + '\n')

function localSlugs(): string[] {
  if (!existsSync(DIR)) return []
  return readdirSync(DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(metaPath(d.name)))
    .map((d) => d.name)
    .sort()
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: Math.max(1, n) }, async () => {
      for (let x = queue.shift(); x !== undefined; x = queue.shift()) await fn(x)
    }),
  )
}

function publishedIndex(): CourtIndexItem[] {
  return localSlugs()
    .map(readMeta)
    .filter((c): c is Court => !!c && c.r2.complete)
    .map(toIndexItem)
    .sort((a, b) => a.name.localeCompare(b.name))
}

async function remoteIndex(): Promise<CourtIndexItem[]> {
  const buf = await getObject('courts/index.json')
  return buf ? (JSON.parse(buf.toString()) as CourtIndexItem[]) : []
}

/** Starts from the live R2 index so courts published from another machine are kept. */
export async function uploadIndex(): Promise<number> {
  const items = buildRemoteIndex(await remoteIndex(), publishedIndex(), [])
  await putObject('courts/index.json', JSON.stringify(items), 'application/json')
  return items.length
}

async function uploadCourt(slug: string) {
  const c = readMeta(slug)
  if (!c) return console.log(`✗ ${slug}: no meta.json`)
  const local = c.images.map((i) => ({ file: i.file, bytes: statSync(join(DIR, slug, i.file)).size }))
  const plan = planUpload(c, local)
  if (dry) {
    for (const f of plan.put) console.log(`  put courts/${slug}/${f}`)
    for (const k of plan.remove) console.log(`  delete ${k}`)
    return
  }
  for (const f of plan.put.filter((f) => f !== 'meta.json')) {
    await putObject(`courts/${slug}/${f}`, readFileSync(join(DIR, slug, f)), 'image/webp')
  }
  if (plan.remove.length) await deleteObjects(plan.remove)
  const done: Court = {
    ...c,
    r2: {
      complete: true,
      uploadedAt: new Date().toISOString(),
      files: Object.fromEntries(local.map((f) => [f.file, { key: `courts/${slug}/${f.file}`, bytes: f.bytes }])),
    },
  }
  await putObject(`courts/${slug}/meta.json`, JSON.stringify(done), 'application/json')
  writeMeta(done)
  console.log(`✓ ${slug} (${plan.put.length - 1} photos uploaded${plan.remove.length ? `, ${plan.remove.length} removed` : ''})`)
}

async function main() {
  switch (cmd) {
    case 'status': {
      const all = localSlugs()
      let pending = 0
      for (const s of all) {
        const c = readMeta(s)!
        if (!c.r2.complete) pending++
        console.log(`${c.r2.complete ? '✓' : '✗'} ${s}${c.r2.complete ? '' : ' (pending)'}`)
      }
      console.log(`${all.length} courts, ${pending} pending`)
      break
    }
    case 'upload': {
      const targets = slugs.length ? slugs : localSlugs().filter((s) => !readMeta(s)!.r2.complete)
      console.log(`${dry ? '[dry-run] ' : ''}uploading ${targets.length} court(s)`)
      await pool(targets, Number(values.concurrency), uploadCourt)
      if (dry) console.log(`  put courts/index.json (${publishedIndex().length + targets.length} max)`)
      else console.log(`index.json: ${await uploadIndex()} published courts`)
      break
    }
    case 'clear': {
      const targets = values.all ? localSlugs() : slugs
      for (const s of targets) {
        const c = readMeta(s)
        if (!c) continue
        writeMeta({ ...c, r2: { ...c.r2, complete: false, files: {} } })
        console.log(`cleared ${s}`)
      }
      break
    }
    case 'pull': {
      mkdirSync(DIR, { recursive: true })
      const remoteIdx = await remoteIndex()
      const metaKeys = (await listKeys('courts/')).filter((k) => /^courts\/[^/]+\/meta\.json$/.test(k))
      // Courts deleted on R2 from another machine: unpublish locally so the build skips them.
      const remoteSlugs = new Set(metaKeys.map((k) => k.split('/')[1]))
      const local = localSlugs().map(readMeta).filter((c): c is Court => !!c)
      for (const s of staleLocalSlugs(local, remoteSlugs)) {
        const c = readMeta(s)!
        writeMeta({ ...c, r2: { ...c.r2, complete: false, files: {} } })
        console.log(`! ${s}: not on R2 any more, marked unpublished`)
      }
      let wrote = 0
      let kept = 0
      await pool(metaKeys, 8, async (key) => {
        const buf = await getObject(key)
        if (!buf) return
        const remote = JSON.parse(buf.toString()) as Court
        const local = readMeta(remote.slug)
        if (!shouldPullOverwrite(local, remote)) return void kept++
        mkdirSync(join(DIR, remote.slug), { recursive: true })
        writeMeta(remote)
        wrote++
      })
      const gone = new Set(staleLocalSlugs(local, remoteSlugs))
      writeIndex(DIR, mergeIndex(remoteIdx, readIndex(DIR)).filter((x) => remoteSlugs.has(x.slug) || !gone.has(x.slug)))
      console.log(`pulled ${wrote} meta.json, kept ${kept} with unpublished edits, index ${remoteIdx.length} remote`)
      break
    }
    default:
      console.error('usage: bun run r2:courts status | upload [slug…] [--dry-run] | clear <slug…>|--all | pull')
      process.exit(1)
  }
}

await main().catch((e: unknown) => {
  console.error(`✗ ${(e as Error).message}`)
  process.exit(1)
})
