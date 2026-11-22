import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bucket } from './r2.ts'

export type PublishObject = { key: string; body: Buffer; contentType: string }
const WRANGLER = fileURLToPath(new URL('../../node_modules/wrangler/bin/wrangler.js', import.meta.url))
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex')

/** Upload in order through the Wrangler CLI login (no .env keys needed) and verify each object by SHA-256. */
export async function publishObjects(objects: PublishObject[]): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'events-ph-r2-'))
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
