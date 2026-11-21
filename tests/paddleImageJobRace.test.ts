import { PassThrough } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { expect, test, vi } from 'vitest'
import { readPaddles } from '../scripts/lib/paddles.ts'

const state = vi.hoisted(() => ({ download: vi.fn(), importImage: vi.fn(), startJob: vi.fn() }))
vi.mock('../scripts/lib/paddleImages.ts', () => ({ downloadPaddleImage: state.download, importPaddleImage: state.importImage }))
vi.mock('../scripts/lib/devJobs.ts', async original => ({ ...await original<typeof import('../scripts/lib/devJobs.ts')>(), runningJob: () => undefined, startJob: state.startJob }))
import { devDebug } from '../vite-plugin-dev-debug.ts'

test('a job whose request body arrives slowly cannot start during an image import', async () => {
  const paddle = readPaddles('public/paddle.json')[0]
  let release!: (buffer: Buffer) => void
  state.download.mockReturnValue(new Promise<Buffer>(resolve => { release = resolve }))
  state.importImage.mockResolvedValue(paddle)
  state.startJob.mockReturnValue({ id: 'should-not-start' })
  let handler!: (req: IncomingMessage, res: ServerResponse) => void
  const hook = devDebug().configureServer as (server: unknown) => void
  hook({ middlewares: { use: (path: string, callback: typeof handler) => { if (path === '/__debug') handler = callback } } })
  const request = (path: string) => {
    const stream = Object.assign(new PassThrough(), { url: path, method: 'POST', headers: { host: 'localhost:5173', 'content-type': 'application/json' } })
    let finish!: (response: { status: number; body: unknown }) => void
    const response = new Promise<{ status: number; body: unknown }>(resolve => { finish = resolve })
    const res = { statusCode: 0, headersSent: false, setHeader: () => {}, end: (text: string) => finish({ status: res.statusCode, body: JSON.parse(text) }) }
    handler(stream as unknown as IncomingMessage, res as unknown as ServerResponse)
    return { stream, response }
  }
  const job = request('/jobs')
  job.stream.write('{"kind":')
  // Let the job reach its request-body await before beginning the image operation.
  await new Promise<void>(resolve => setImmediate(resolve))
  const image = request(`/paddles/${paddle.id}/images/import`)
  image.stream.end('{"imageUrl":"https://example.com/paddle.png"}')
  await vi.waitFor(() => expect(state.download).toHaveBeenCalledOnce())
  try {
    job.stream.end('"paddle-upload"}')
    expect((await job.response).status).toBe(409)
    expect(state.startJob).not.toHaveBeenCalled()
  } finally {
    release(Buffer.from('fixture'))
    await image.response
  }
})
