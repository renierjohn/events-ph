import { describe, expect, test } from 'vitest'
import { addImage, removeImage, replaceImage } from '../scripts/lib/devCourts.ts'
import { planUpload } from '../scripts/lib/r2Plan.ts'
import { JobBusyError, getJob, startProcess, stopJob } from '../scripts/lib/devJobs.ts'
import { rejectRequest } from '../scripts/lib/devGuard.ts'
import { makeCourt } from './fixtures/court.ts'

const A = 'aaaaaaaaaa.webp'
const published = () =>
  makeCourt({
    images: [{ file: A, src: `/courts/bgc-hub/${A}`, source: '' }],
    r2: { complete: true, files: { [A]: { key: `courts/bgc-hub/${A}`, bytes: 10 } } },
  })

describe('re-adding a removed photo', () => {
  test('remove then add same file un-queues the R2 delete and forces re-upload', () => {
    const c = addImage(removeImage(published(), A), A, '')
    expect(c.r2.removed ?? []).toEqual([])
    const plan = planUpload(c, [{ file: A, bytes: 10 }])
    expect(plan.put).toContain(A)
    expect(plan.remove).toEqual([])
  })
  test('replace A→B then B→A', () => {
    const B = 'bbbbbbbbbb.webp'
    const c = replaceImage(replaceImage(published(), A, B), B, A)
    expect(planUpload(c, [{ file: A, bytes: 10 }]).remove).not.toContain(`courts/bgc-hub/${A}`)
  })
  test('planUpload never deletes a key a current image uses', () => {
    const c = makeCourt({
      images: [{ file: A, src: '', source: '' }],
      r2: { complete: false, files: {}, removed: [`courts/bgc-hub/${A}`] },
    })
    expect(planUpload(c, [{ file: A, bytes: 1 }]).remove).toEqual([])
  })
})

describe('rejectRequest', () => {
  const ok = { host: 'localhost:5173', origin: 'http://localhost:5173', 'content-type': 'application/json' }
  test('same-origin JSON passes', () => expect(rejectRequest('POST', ok)).toBeNull())
  test('cross-site origin rejected', () =>
    expect(rejectRequest('POST', { ...ok, origin: 'https://evil.example' })).not.toBeNull())
  test('sec-fetch-site cross-site rejected', () =>
    expect(rejectRequest('GET', { host: ok.host, 'sec-fetch-site': 'cross-site' })).not.toBeNull())
  test('mutation without JSON or image content type rejected', () =>
    expect(rejectRequest('POST', { host: ok.host, 'content-type': 'text/plain' })).not.toBeNull())
  test('image upload passes', () =>
    expect(rejectRequest('POST', { host: ok.host, 'content-type': 'image/png', 'x-debug': '1' })).toBeNull())
  test('GET without origin passes', () => expect(rejectRequest('GET', { host: ok.host })).toBeNull())
})

describe('global job lock', () => {
  test('any running job blocks other kinds', async () => {
    const j = startProcess('scrape', process.execPath, ['-e', 'setTimeout(() => {}, 3000)'])
    expect(() => startProcess('delete', process.execPath, ['-e', '1'])).toThrow(JobBusyError)
    stopJob(j.id)
    expect(() => startProcess('upload', process.execPath, ['-e', '1'])).toThrow(JobBusyError)
    for (let i = 0; i < 60 && getJob(j.id)!.status === 'running'; i++) await new Promise((r) => setTimeout(r, 50))
    expect(getJob(j.id)!.status).toBe('stopped')
  })
})
