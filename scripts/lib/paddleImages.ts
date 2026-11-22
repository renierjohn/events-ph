import { lookup } from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP } from 'node:net'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import sharp from 'sharp'
import type { Paddle } from '../../src/types/paddle.ts'
import { PaddleError, readPaddles, setBrandImage, setPaddleImage } from './paddles.ts'
import { paddleBrandImageDir } from '../../src/types/paddle.ts'
import { photoFileName } from './maps.ts'
import { toWebpUnder } from './webp.ts'

const MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024
const blocked = new BlockList()
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(address, prefix, 'ipv4')
const globalV6 = new BlockList()
globalV6.addSubnet('2000::', 3, 'ipv6')
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) blocked.addSubnet(address, prefix, 'ipv6')

/** Conservative globally routable addresses only; mapped IPv4 and transition networks are excluded. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !blocked.check(address, 'ipv4')
  return family === 6 && globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6')
}

export function validateImageUrl(value: string): URL {
  let url: URL
  try { url = new URL(value) } catch { throw new PaddleError(400, 'Invalid image URL') }
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
    !hostname || hostname.toLowerCase() === 'localhost' || hostname.toLowerCase().endsWith('.localhost') ||
    (isIP(hostname) && !isPublicAddress(hostname))) {
    throw new PaddleError(400, 'Image URL must use a public HTTP or HTTPS address with a standard port')
  }
  return url
}

async function assertRasterImage(buffer: Buffer): Promise<void> {
  if (!buffer.length || buffer.length > MAX_DOWNLOAD_BYTES) throw new PaddleError(400, 'Image must be between 1 byte and 10 MiB')
  try {
    const metadata = await sharp(buffer).metadata()
    if (!metadata.format || metadata.format === 'svg' || !metadata.width || !metadata.height) throw new Error('Not a raster image')
  } catch { throw new PaddleError(400, 'File must be a valid raster image') }
}

/** Resolve once, validate every answer, and pin the chosen address in the socket lookup. */
export async function downloadPaddleImage(value: string): Promise<Buffer> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(new Error('Image download timed out')), 15_000)
  try {
    let current = validateImageUrl(value)
    for (let redirects = 0; ; redirects++) {
      controller.signal.throwIfAborted()
      const hostname = current.hostname.replace(/^\[|\]$/g, '')
      const answers = isIP(hostname) ? [{ address: hostname, family: isIP(hostname) }] : await Promise.race([
        lookup(hostname, { all: true, verbatim: true }),
        new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true })),
      ])
      if (!answers.length || answers.some(answer => !isPublicAddress(answer.address))) throw new PaddleError(400, 'Image host resolves to a nonpublic address')
      controller.signal.throwIfAborted()
      const target = answers[0]!
      const result = await new Promise<Buffer | URL>((resolve, reject) => {
        const request = (current.protocol === 'https:' ? https : http).get(current, {
          signal: controller.signal,
          family: target.family,
          lookup: (_hostname, _options, callback) => callback(null, target.address, target.family),
          headers: { Accept: 'image/*', 'User-Agent': 'EventsPH-PaddleImages/1.0' },
        }, response => {
          const status = response.statusCode ?? 0
          if ([301, 302, 303, 307, 308].includes(status)) {
            response.destroy()
            if (redirects >= 3 || !response.headers.location) { reject(new PaddleError(400, 'Too many image redirects or missing redirect URL')); return }
            try { resolve(validateImageUrl(new URL(response.headers.location, current).href)) } catch (error) { reject(error) }
            return
          }
          const contentType = (response.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase()
          if (status < 200 || status >= 300 || !contentType.startsWith('image/') || contentType === 'image/svg+xml') {
            response.destroy()
            reject(new PaddleError(400, 'Image download did not return a raster image'))
            return
          }
          if (Number(response.headers['content-length']) > MAX_DOWNLOAD_BYTES) {
            response.destroy(); reject(new PaddleError(400, 'Image exceeds 10 MiB')); return
          }
          let size = 0
          const chunks: Buffer[] = []
          response.on('data', (chunk: Buffer) => {
            size += chunk.length
            if (size > MAX_DOWNLOAD_BYTES) { response.destroy(); reject(new PaddleError(400, 'Image exceeds 10 MiB')); return }
            chunks.push(chunk)
          })
          response.on('end', () => resolve(Buffer.concat(chunks)))
          response.on('error', reject)
          response.on('aborted', () => reject(new PaddleError(400, 'Image download was interrupted')))
        })
        request.on('error', reject)
      })
      if (result instanceof URL) { current = result; continue }
      await assertRasterImage(result)
      return result
    }
  } finally { clearTimeout(timeout) }
}

function validateMetadataUrl(value: string): void {
  if (value === '') return
  try {
    const url = new URL(value)
    if (value.length > 2000 || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid URL')
  } catch { throw new PaddleError(400, 'Image source and page URLs must be HTTP or HTTPS URLs without credentials') }
}

async function saveWebp(catalogPath: string, dir: string, buffer: Buffer): Promise<string> {
  await assertRasterImage(buffer)
  const webp = await toWebpUnder(buffer, 200_000)
  if (webp.length > 200_000) throw new PaddleError(400, 'Unable to optimize image below 200 kB')
  const file = photoFileName(webp)
  const directory = join(dirname(catalogPath), 'paddles', dir)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, file), webp)
  return file
}

/** Save one shared image for a brand and point that brand's paddles at it. */
export async function importBrandImage(catalogPath: string, brand: string, buffer: Buffer, sourceUrl: string, pageUrl?: string, replaceCustom = false): Promise<Paddle[]> {
  const match = readPaddles(catalogPath).find(paddle => paddle.brand.trim().toLowerCase() === brand.trim().toLowerCase())
  if (!match) throw new PaddleError(404, 'Brand not found')
  validateMetadataUrl(sourceUrl)
  if (pageUrl !== undefined) validateMetadataUrl(pageUrl)
  const dir = paddleBrandImageDir(match.brand)
  const file = await saveWebp(catalogPath, dir, buffer)
  return setBrandImage(catalogPath, match.brand, { file, src: `/paddles/${dir}/${file}`, sourceUrl, ...(pageUrl ? { pageUrl } : {}) }, replaceCustom)
}

export async function importPaddleImage(catalogPath: string, id: string, buffer: Buffer, sourceUrl: string, pageUrl?: string): Promise<Paddle> {
  if (!readPaddles(catalogPath).some(paddle => paddle.id === id)) throw new PaddleError(404, 'Paddle not found')
  validateMetadataUrl(sourceUrl)
  if (pageUrl !== undefined) validateMetadataUrl(pageUrl)
  const file = await saveWebp(catalogPath, id, buffer)
  return setPaddleImage(catalogPath, id, { file, src: `/paddles/${id}/${file}`, sourceUrl, ...(pageUrl ? { pageUrl } : {}) })
}
