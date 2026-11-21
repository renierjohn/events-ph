import { chromium } from 'playwright'
import type { PaddleImageCandidate } from '../../src/types/paddle.ts'
import { browserChannel } from './refresh.ts'

export class GoogleImageSearchError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

const decode = (text: string) => text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
const attr = (html: string, name: string) => {
  const match = html.match(new RegExp('(?:^|\\s)' + name + '=["\\\']([^"\\\']*)["\\\']', 'i'))
  return match ? decode(match[1]) : ''
}
const safeUrl = (value: string): string | undefined => {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined
  } catch { return undefined }
}
const isThumbnail = (url: string) => /encrypted-tbn\d*\.gstatic\.com|\/images\/branding\/|\/favicon/i.test(url)

export function defaultPaddleImageQuery(paddle: { brand: string; model: string }): string {
  const model = paddle.model.replace(/\s*\([^)]*\)/g, '').trim()
  const name = model.toLowerCase().includes(paddle.brand.trim().toLowerCase()) ? model : `${paddle.brand.trim()} ${model}`
  return (/pickleball paddle/i.test(name) ? name : `${name} pickleball paddle`).slice(0, 400)
}

/** Parse links and image tuples as data; never evaluate Google's script contents. */
export function parseGoogleImageResults(html: string, query: string, max = 8): PaddleImageCandidate[] {
  const results: PaddleImageCandidate[] = []
  const seen = new Set<string>()
  const push = (image: string, thumbnail: string, title: string, page?: string, width?: number, height?: number) => {
    const imageUrl = safeUrl(image)
    if (!imageUrl || isThumbnail(imageUrl) || seen.has(imageUrl)) return
    seen.add(imageUrl)
    const pageUrl = page ? safeUrl(page) : undefined
    results.push({ imageUrl, thumbnailUrl: safeUrl(thumbnail) ?? imageUrl, title: title.trim() || query, ...(pageUrl ? { pageUrl } : {}), ...(width ? { width } : {}), ...(height ? { height } : {}) })
  }
  for (const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attr(match[1], 'href')
    if (!href.includes('imgurl=')) continue
    try {
      const url = new URL(href, 'https://www.google.com')
      const image = match[2].match(/<img\b([^>]*)>/i)?.[1] ?? ''
      push(url.searchParams.get('imgurl') ?? '', attr(image, 'src'), attr(image, 'alt'), url.searchParams.get('imgrefurl') ?? undefined)
    } catch { /* Not a Google image-result link. */ }
  }
  for (const match of html.matchAll(/<img\b([^>]*)>/gi)) {
    const original = attr(match[1], 'data-iurl')
    if (original) push(original, attr(match[1], 'src'), attr(match[1], 'alt'))
  }
  let thumbnail = ''
  for (const match of html.matchAll(/\[\s*("(?:\\.|[^"\\])*")\s*,\s*(\d{2,5})\s*,\s*(\d{2,5})\s*\]/g)) {
    try {
      const url: unknown = JSON.parse(match[1])
      if (typeof url !== 'string') continue
      if (isThumbnail(url)) { thumbnail = url; continue }
      const height = Number(match[2]), width = Number(match[3])
      if (Math.max(width, height) < 400) continue
      push(url, thumbnail || url, query, undefined, width, height)
      thumbnail = ''
    } catch { /* Ignore malformed tuples. */ }
  }
  return results.slice(0, Math.min(12, Math.max(1, max)))
}

let searching = false

export async function searchGooglePaddleImages(query: string, max = 8): Promise<PaddleImageCandidate[]> {
  const search = query.trim()
  if (search.length < 2 || search.length > 400) throw new GoogleImageSearchError(400, 'Search query must contain between 2 and 400 characters')
  if (searching) throw new GoogleImageSearchError(409, 'Another image search is running. Please wait for it to finish.')
  searching = true
  let browser
  try {
    browser = await chromium.launch({ channel: browserChannel(), headless: true, timeout: 15000 })
    const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 1000 } })
    await page.goto(`https://www.google.com/search?udm=2&hl=en&q=${encodeURIComponent(search)}`, { waitUntil: 'domcontentloaded', timeout: 20000 })
    const reject = page.getByRole('button', { name: 'Reject all', exact: true })
    if (await reject.count()) await reject.first().click({ timeout: 3000 })
    await page.waitForFunction(() => document.images.length > 5 || /unusual traffic|not a robot/i.test(document.body.innerText), undefined, { timeout: 5000 }).catch(() => {})
    const text = await page.locator('body').innerText()
    if (page.url().includes('/sorry/') || /unusual traffic|not a robot|automated queries/i.test(text)) {
      throw new GoogleImageSearchError(429, 'Google requested verification. Open Google Images in your browser, then paste an image URL or upload a file. Automated verification is not supported.')
    }
    const results = parseGoogleImageResults(await page.content(), search, max)
    if (!results.length) throw new GoogleImageSearchError(502, 'Google returned no usable full-size image results. Open Google Images to choose an image URL, or upload a file.')
    return results
  } catch (error) {
    if (error instanceof GoogleImageSearchError) throw error
    throw new GoogleImageSearchError(502, `Google image search is unavailable: ${(error as Error).message.slice(0, 250)}. Try an image URL or a local upload.`)
  } finally {
    searching = false
    await browser?.close()
  }
}
