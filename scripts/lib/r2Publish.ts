import { createHash } from 'node:crypto'
import { getObject, putObject } from './r2.ts'

export type PublishObject = { key: string; body: Buffer; contentType: string }
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex')

/** Upload in order through the Wrangler login and verify each object by SHA-256. */
export async function publishObjects(objects: PublishObject[]): Promise<void> {
  for (const object of objects) {
    await putObject(object.key, object.body, object.contentType)
    const remote = await getObject(object.key)
    if (!remote || hash(remote) !== hash(object.body)) throw new Error(`R2 verification failed: ${object.key}`)
    console.log(`Verified ${object.key} (SHA-256 ${hash(object.body)})`)
  }
}
