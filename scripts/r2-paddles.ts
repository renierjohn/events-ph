#!/usr/bin/env bun
/** Upload paddle images before paddle.json and verify every remote object. --dry-run validates only. */
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { planPaddleUpload } from './lib/paddleUpload.ts'
import { bucket, getObject, putObject } from './lib/r2.ts'

const FILE = fileURLToPath(new URL('../public/paddle.json', import.meta.url))
const WRANGLER = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url))
const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false } } })
const hash = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')

async function main() {
  const { paddles, objects } = planPaddleUpload(FILE)
  console.log(`${paddles.length} paddles and ${objects.length - 1} images validated. Target: ${bucket()}`)
  if (values['dry-run']) { console.log('Dry run: no remote changes.'); return }
  if (['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'].every(name => !!process.env[name])) {
    for (const object of objects) {
      await putObject(object.key, object.body, object.contentType)
      const remote = await getObject(object.key)
      if (!remote || hash(remote) !== hash(object.body)) throw new Error(`R2 verification failed: ${object.key}`)
      console.log(`Verified ${object.key} (SHA-256 ${hash(object.body)})`)
    }
  } else {
    const dir = mkdtempSync(join(tmpdir(), 'events-ph-paddle-upload-'))
    try {
      const run = (args: string[]) => {
        const result = spawnSync('node', [WRANGLER, 'r2', 'object', ...args, '--remote'], { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } })
        if (result.error) throw result.error
        if (result.status !== 0) throw new Error(`Wrangler ${args[0]} failed (${result.status ?? result.signal})`)
      }
      for (const [index, object] of objects.entries()) {
        const snapshot = join(dir, `snapshot-${index}`)
        const verification = join(dir, `remote-${index}`)
        writeFileSync(snapshot, object.body)
        run(['put', `${bucket()}/${object.key}`, '--file', snapshot, '--content-type', object.contentType])
        run(['get', `${bucket()}/${object.key}`, '--file', verification])
        if (hash(readFileSync(verification)) !== hash(object.body)) throw new Error(`R2 verification failed: ${object.key}`)
        console.log(`Verified ${object.key} (SHA-256 ${hash(object.body)})`)
      }
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }
  console.log(`Verified ${paddles.length} paddles and ${objects.length - 1} images in R2: ${bucket()}/paddle.json`)
}

main().catch((error: unknown) => { console.error((error as Error).message); process.exitCode = 1 })
