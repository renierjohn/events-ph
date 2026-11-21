import { afterEach, describe, expect, it, vi } from 'vitest'
import { lookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { downloadPaddleImage, importPaddleImage, isPublicAddress, validateImageUrl } from '../scripts/lib/paddleImages.ts'

const directories: string[] = []
vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }))
afterEach(async () => { vi.restoreAllMocks(); await Promise.all(directories.splice(0).map(p => rm(p, { recursive: true, force: true }))) })
const paddle = { id: 'test-paddle', brand: 'Brand', model: 'Model', originalPrice: 100, currency: 'USD', exchangeRateToPhp: 58, pricePhp: 5800, specs: 'Carbon', productReference: 'REF-1', sourceUrl: 'https://example.com/paddle' }
async function catalog() {
  const dir = await mkdtemp(join(tmpdir(), 'paddle-images-'))
  directories.push(dir)
  const path = join(dir, 'paddle.json')
  await writeFile(path, JSON.stringify([paddle]))
  return { dir, path }
}

describe('paddle image boundaries', () => {
  it.each(['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1', '224.0.0.1', '192.0.2.1', '::1', '::', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '2001:db8::1', '2002:7f00:1::'])('blocks nonpublic address %s', address => {
    expect(isPublicAddress(address)).toBe(false)
  })
  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('accepts public address %s', address => expect(isPublicAddress(address)).toBe(true))
  it.each(['file:///tmp/image.png', 'https://user:pass@example.com/a', 'http://example.com:8080/a', 'http://localhost/a', 'http://127.1/a', 'http://[::1]/a'])('rejects unsafe URL %s', url => expect(() => validateImageUrl(url)).toThrow())
  it('allows standard HTTPS image addresses', () => expect(validateImageUrl('https://example.com/a.png').hostname).toBe('example.com'))
  it('rejects an unsafe download before opening a connection', async () => await expect(downloadPaddleImage('http://169.254.169.254/image')).rejects.toThrow())
})

describe('image HTTP boundary', () => {
  function response(status: number, headers: Record<string, string>, body: Buffer) {
    const stream = Readable.from([body]) as unknown as http.IncomingMessage
    stream.statusCode = status
    stream.headers = headers
    return stream
  }
  function serve(responses: http.IncomingMessage[]) {
    return vi.spyOn(https, 'get').mockImplementation((_url, _options, callback) => {
      const next = responses.shift()!
      queueMicrotask(() => callback!(next))
      return new EventEmitter() as http.ClientRequest
    })
  }
  it('rejects a host with any private DNS answer before connecting', async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: '1.1.1.1', family: 4 }, { address: '10.1.2.3', family: 4 }])
    const connection = vi.spyOn(https, 'get')
    await expect(downloadPaddleImage('https://images.example.com/a')).rejects.toThrow('nonpublic')
    expect(connection).not.toHaveBeenCalled()
  })
  it('pins the DNS address used by the actual HTTP transport', async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: '1.1.1.1', family: 4 }])
    const image = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'white' } }).png().toBuffer()
    const connection = serve([response(200, { 'content-type': 'image/png' }, image)])
    expect(await downloadPaddleImage('https://images.example.com/a')).toEqual(image)
    const options = connection.mock.calls[0]![1] as https.RequestOptions
    const pinned = vi.fn()
    options.lookup!('images.example.com', {}, pinned)
    expect(pinned).toHaveBeenCalledWith(null, '1.1.1.1', 4)
  })
  it('blocks redirects to private hosts', async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: '1.1.1.1', family: 4 }])
    const connection = serve([response(302, { location: 'http://127.0.0.1/private' }, Buffer.alloc(0))])
    await expect(downloadPaddleImage('https://images.example.com/a')).rejects.toThrow('public')
    expect(connection).toHaveBeenCalledTimes(1)
  })
  it('stops after three redirects', async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: '1.1.1.1', family: 4 }])
    const connection = serve(Array.from({ length: 4 }, () => response(302, { location: '/next' }, Buffer.alloc(0))))
    await expect(downloadPaddleImage('https://images.example.com/a')).rejects.toThrow('redirect')
    expect(connection).toHaveBeenCalledTimes(4)
  })
  it.each(['text/html', 'image/svg+xml'])('rejects %s content', async contentType => {
    vi.mocked(lookup).mockResolvedValue([{ address: '1.1.1.1', family: 4 }])
    serve([response(200, { 'content-type': contentType }, Buffer.from('not a raster'))])
    await expect(downloadPaddleImage('https://images.example.com/a')).rejects.toThrow('raster')
  })
  it('rejects raster labels on invalid image bytes', async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: '1.1.1.1', family: 4 }])
    serve([response(200, { 'content-type': 'image/png' }, Buffer.from('invalid'))])
    await expect(downloadPaddleImage('https://images.example.com/a')).rejects.toThrow('raster')
  })
  it('limits streamed bodies even without a content length', async () => {
    vi.mocked(lookup).mockResolvedValue([{ address: '1.1.1.1', family: 4 }])
    serve([response(200, { 'content-type': 'image/png' }, Buffer.alloc(10 * 1024 * 1024 + 1))])
    await expect(downloadPaddleImage('https://images.example.com/a')).rejects.toThrow('10 MiB')
  })
})

describe('paddle image storage', () => {
  it('stores optimized WebP with immutable name and preserves every paddle field', async () => {
    const { path, dir } = await catalog()
    const buffer = await sharp({ create: { width: 120, height: 240, channels: 3, background: '#ee3300' } }).png().toBuffer()
    const updated = await importPaddleImage(path, paddle.id, buffer, 'https://example.com/original.png', 'https://example.com/product')
    expect(updated).toMatchObject(paddle)
    expect(updated.image).toMatchObject({ file: expect.stringMatching(/^[a-f0-9]{10}\.webp$/), src: expect.stringMatching(/^\/paddles\/test-paddle\/[a-f0-9]{10}\.webp$/), sourceUrl: 'https://example.com/original.png', pageUrl: 'https://example.com/product' })
    const bytes = await readFile(join(dir, updated.image!.src.slice(1)))
    expect(bytes.length).toBeLessThanOrEqual(200_000)
    expect((await sharp(bytes).metadata()).format).toBe('webp')
    expect(JSON.parse(await readFile(path, 'utf8'))[0]).toEqual(updated)
  })
  it('supports local uploads without source URL', async () => {
    const { path } = await catalog()
    const buffer = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'white' } }).png().toBuffer()
    expect((await importPaddleImage(path, paddle.id, buffer, '')).image?.sourceUrl).toBe('')
  })
  it.each(['invalid-image', 'missing-record', 'invalid-source', 'invalid-page', 'svg'])('makes no disk changes for %s', async failure => {
    const { path, dir } = await catalog()
    const before = await readFile(path, 'utf8')
    const image = failure === 'invalid-image' ? Buffer.from('not an image') : failure === 'svg' ? Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"></svg>') : await sharp({ create: { width: 2, height: 2, channels: 3, background: 'white' } }).png().toBuffer()
    await expect(importPaddleImage(path, failure === 'missing-record' ? 'missing' : paddle.id, image, failure === 'invalid-source' ? 'https://user:pass@example.com/a' : '', failure === 'invalid-page' ? 'javascript:alert(1)' : undefined)).rejects.toThrow()
    expect(await readFile(path, 'utf8')).toBe(before)
    expect(await readdir(dir)).toEqual(['paddle.json'])
  })
})
