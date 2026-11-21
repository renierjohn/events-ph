import { expect, test } from 'vitest'
import { JobBusyError, getJob, startProcess } from '../scripts/lib/devJobs.ts'

const waitDone = async (id: string) => {
  for (let i = 0; i < 100; i++) {
    const j = getJob(id)!
    if (j.status !== 'running') return j
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error('timeout')
}

test('collects output and finishes', async () => {
  const job = startProcess('scrape', process.execPath, ['-e', "console.log('hi')"])
  const done = await waitDone(job.id)
  expect(done.status).toBe('done')
  expect(done.lines).toContain('hi')
})

test('one job per kind at a time', async () => {
  const job = startProcess('upload', process.execPath, ['-e', 'setTimeout(() => {}, 1500)'])
  expect(() => startProcess('upload', process.execPath, ['-e', '1'])).toThrow(JobBusyError)
  await waitDone(job.id).catch(() => {})
})
