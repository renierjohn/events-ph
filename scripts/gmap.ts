#!/usr/bin/env bun
/**
 * Scrape pickleball courts from Google Maps into public/courts/.
 *
 *   bun run scrape:courts "Taguig, Metro Manila" --max 20 --images 6
 *   bun run scrape:courts "Cebu City, Cebu" --in "Mandaue, Cebu" --max 10
 *   bun run scrape:courts --login                 # sign in to Google once; later runs reuse the profile
 *   bun run scrape:courts --refresh [slug ...]    # re-scrape courts you already have (all when no slug)
 *   bun run scrape:courts "Taguig, Metro Manila" --list --max 20   # print results as `@candidate {json}`, save nothing
 *   bun run scrape:courts "Taguig, Metro Manila" --url "<link>" [--url "<link>" ...]   # save confirmed places; skip saved/deleted
 *   flags: --max N (20) --images N (6) --query "pickleball court" --headful --keep-all
 *
 * No Google sign-in is needed. The browser sends a normal desktop Chrome user agent: Playwright's default one
 * ("HeadlessChrome") gets Google's reduced "limited view" (1 photo, no review count, today's hours only).
 * --login is optional. Installed Google Chrome is used when present (SCRAPE_BROWSER=chromium forces the bundled one).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium, type Page } from 'playwright'
import type { Court, CourtImage } from '../src/types/court.ts'
import { mergeIndex, readIndex, toIndexItem, writeIndex } from './lib/courtsIndex.ts'
import { isDeleted, loadDeleted } from './lib/deleted.ts'
import {
  bigPhoto,
  isPickleball,
  isThinScrape,
  parseCoords,
  parseHours,
  parsePlaceId,
  photoFileName,
  safeUrl,
  splitPlace,
} from './lib/maps.ts'
import { browserChannel, refreshCourt } from './lib/refresh.ts'
import { isValidSlug, uniqueSlug } from './lib/slug.ts'
import { toWebpUnder } from './lib/webp.ts'
import type { Candidate } from '../src/debug/gmapCandidates.ts'

export const COURTS_DIR = fileURLToPath(new URL('../public/courts', import.meta.url))

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    max: { type: 'string', default: '20' },
    images: { type: 'string', default: '6' },
    query: { type: 'string', default: 'pickleball court' },
    in: { type: 'string' },
    headful: { type: 'boolean', default: false },
    'keep-all': { type: 'boolean', default: false },
    login: { type: 'boolean', default: false },
    refresh: { type: 'boolean', default: false },
    list: { type: 'boolean', default: false },
    url: { type: 'string', multiple: true },
  },
})

const PROFILE_DIR = fileURLToPath(new URL('../.playwright-profile', import.meta.url))

const CHANNEL = browserChannel()
// Headless Chromium announces itself as "HeadlessChrome", which gets Google's limited view.
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
const CHANNEL_FILE = join(PROFILE_DIR, '.browser')

/** Opens the persistent profile in the same browser that signed in (see browserChannel). */
/** Chrome leaves SingletonLock (-> "<host>-<pid>") behind when killed. Drop it if that process is gone. */
function clearStaleLock() {
  const lock = join(PROFILE_DIR, 'SingletonLock')
  let target: string
  try {
    target = readlinkSync(lock)
  } catch {
    return
  }
  const pid = Number(target.split('-').pop())
  try {
    if (pid) process.kill(pid, 0)
    console.error(`✗ another browser (pid ${pid}) is using ${PROFILE_DIR}. Close it and try again.`)
    process.exit(1)
  } catch {
    rmSync(lock, { force: true })
  }
}

async function openBrowser(headless: boolean) {
  clearStaleLock()
  const used = existsSync(CHANNEL_FILE) ? readFileSync(CHANNEL_FILE, 'utf8').trim() : null
  const now = CHANNEL ?? 'chromium'
  if (used && used !== now)
    console.warn(`! signed in with ${used}, now using ${now}: the Google session won't carry over. Run --login again.`)
  return chromium.launchPersistentContext(PROFILE_DIR, {
    channel: CHANNEL,
    headless,
    userAgent: DESKTOP_UA,
    locale: 'en-US',
    viewport: { width: 1280, height: 900 },
  })
}

if (values.login) {
  console.log(`Opening ${CHANNEL === 'chrome' ? 'Google Chrome' : "Playwright's Chromium (Google Chrome not found)"}…`)
  const ctx = await openBrowser(false)
  mkdirSync(PROFILE_DIR, { recursive: true })
  writeFileSync(CHANNEL_FILE, CHANNEL ?? 'chromium')
  const page = ctx.pages()[0] ?? (await ctx.newPage())
  await page.goto('https://accounts.google.com/ServiceLogin?continue=https://www.google.com/maps')
  console.log('Sign in to Google in the opened window, then close the window.')
  await new Promise<void>((r) => ctx.on('close', () => r()))
  process.exit(0)
}

const place = positionals[0]
if (!place && !values.refresh) {
  console.error(
    'usage: bun run scrape:courts "<City, Province>" [--in "<search place>"] [--max 20] [--images 6]\n' +
      '       bun run scrape:courts --refresh [slug ...]\n' +
      '       bun run scrape:courts --login',
  )
  process.exit(1)
}
const max = Number(values.max)
const maxImages = Number(values.images)
const searchPlace = values.in ?? place ?? ''
const { city, province } = splitPlace(place ?? '')

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const jitter = () => sleep(1000 + Math.random() * 2000)

async function acceptConsent(page: Page) {
  if (!page.url().includes('consent.google')) return
  const btn = page.getByRole('button', { name: /accept all|reject all/i }).first()
  await btn.click().catch(() => {})
  await page.waitForURL(/google\.[a-z.]+\/maps/, { timeout: 15000 }).catch(() => {})
}

async function collectResultLinks(page: Page, limit: number): Promise<string[]> {
  const url = `https://www.google.com/maps/search/${encodeURIComponent(`${values.query} in ${searchPlace}`)}?hl=en`
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await acceptConsent(page)
  // A single exact hit opens the place directly instead of a feed.
  const feed = page.locator('div[role="feed"]')
  const hasFeed = await feed.waitFor({ timeout: 15000 }).then(
    () => true,
    () => false,
  )
  if (!hasFeed) return page.url().includes('/maps/place/') ? [page.url()] : []

  let uniq: string[] = []
  let last = -1
  for (let i = 0; i < 40; i++) {
    const links = await page.locator('div[role="feed"] a[href*="/maps/place/"]').evaluateAll((as) =>
      as.map((a) => (a as HTMLAnchorElement).href),
    )
    uniq = [...new Set(links)]
    const ended = await page.getByText(/you've reached the end of the list/i).count()
    if (uniq.length >= limit || ended || (uniq.length === last && i > 3)) break
    last = uniq.length
    await feed.evaluate((el) => el.scrollBy(0, el.scrollHeight))
    await sleep(1200)
  }
  // Keep whatever was collected, even if the scroll budget ran out.
  return uniq.slice(0, limit)
}

type Scraped = Omit<Court, 'slug' | 'city' | 'province' | 'thumbnail' | 'images' | 'scrapedAt' | 'r2'> & {
  photoUrls: string[]
}

async function scrapePlace(
  page: Page,
  href: string,
  known?: Pick<Court, 'placeId' | 'coordinates'>,
  photos = true,
): Promise<Scraped | null> {
  await page.goto(href.includes('hl=') ? href : href + (href.includes('?') ? '&' : '?') + 'hl=en', {
    waitUntil: 'domcontentloaded',
  })
  await page.locator('h1').first().waitFor({ timeout: 15000 })
  await sleep(1200)
  // The hours table only shows today until expanded.
  const showHours = page.locator('div[jsaction*="openhours"][jsaction*="dropdown"]').first()
  if (await showHours.count()) {
    await showHours.click().catch(() => {})
    await sleep(600)
  }
  const finalUrl = page.url()
  const coordinates = parseCoords(href) ?? parseCoords(finalUrl) ?? known?.coordinates ?? null
  const placeId = parsePlaceId(href) ?? parsePlaceId(finalUrl) ?? known?.placeId ?? null
  if (!coordinates || !placeId) return null

  const d = await page.evaluate(() => {
    const text = (el: Element | null | undefined) => el?.textContent?.trim() || null
    const label = (sel: string) => {
      const el = document.querySelector(sel)
      const l = el?.getAttribute('aria-label')
      return l ? l.replace(/^[^:]+:\s*/, '').trim() : null
    }
    const main = document.querySelector('div[role="main"]') ?? document
    const name = text(main.querySelector('h1'))
    const category = text(main.querySelector('button[jsaction*="category"]'))
    const ratingLabel = main.querySelector('[role="img"][aria-label*="star" i]')?.getAttribute('aria-label') ?? ''
    const rating = ratingLabel.match(/(\d+(?:\.\d+)?)/)?.[1] ?? null
    const ratingBox = main.querySelector('.F7nice')?.textContent ?? ''
    const reviewsLabel =
      main.querySelector('div.F7nice span[role="img"][aria-label*="review" i]')?.getAttribute('aria-label') ??
      ratingBox.match(/\(([\d,.]+)\)/)?.[1] ??
      main.querySelector('[aria-label$="reviews" i]:not([role="img"])')?.getAttribute('aria-label') ??
      ''
    const reviews = reviewsLabel.replace(/[,.]/g, '').match(/(\d+)/)?.[1] ?? null
    const address = label('button[data-item-id="address"]')
    const phone = label('button[data-item-id^="phone:tel:"]')
    const website = (document.querySelector('a[data-item-id="authority"]') as HTMLAnchorElement | null)?.href ?? null
    const plusCode = label('button[data-item-id="oloc"]')
    const hours: Array<[string, string]> = []
    const rows = document.querySelectorAll('table.eK4R0e tr, table.WgFkxc tr')
    ;(rows.length ? rows : document.querySelectorAll('table tr')).forEach((tr) => {
      const cells = tr.querySelectorAll('td')
      if (cells.length >= 2) {
        const day = text(cells[0]) ?? ''
        const h = cells[1].getAttribute('aria-label') ?? text(cells[1]) ?? ''
        if (day && h) hours.push([day, h.replace(/\s+/g, ' ').replace(/,\s*/g, ', ')])
      }
    })
    return { name, category, rating, reviews, address, phone, website, plusCode, hours }
  })
  if (!d.name) return null

  const photoUrls = photos ? await collectPhotos(page) : []
  return {
    placeId,
    name: d.name,
    category: d.category,
    rating: d.rating ? Number(d.rating) : null,
    reviews: d.reviews ? Number(d.reviews) : null,
    address: d.address,
    phone: d.phone,
    website: safeUrl(d.website),
    plusCode: d.plusCode,
    hours: parseHours(d.hours),
    coordinates,
    mapsUrl: placeId.startsWith('ChIJ')
      ? `https://www.google.com/maps/place/?q=place_id:${placeId}`
      : finalUrl.split('?')[0],
    photoUrls,
  }
}

const PHOTO_RE = /https:\/\/lh\d\.googleusercontent\.com\/(?:p|gps-cs-s|gps-proxy|grass-cs)\/[^"')\s]+/g

async function collectPhotos(page: Page): Promise<string[]> {
  if (maxImages <= 0) return []
  const grab = () =>
    page.evaluate(() => {
      const out: string[] = []
      // Gallery tiles are background images; the rest are <img>. Avatars (/a/, /a-/) never match PHOTO_RE.
      document.querySelectorAll('a[data-photo-index] div[style*="background-image"], div.U39Pmb[style*="background-image"], img[src], [style*="background-image"]').forEach((el) => {
        const src = (el as HTMLImageElement).src || (el as HTMLElement).style.backgroundImage || ''
        out.push(src)
      })
      return out.join(' ')
    })
  const found = new Set<string>()
  const add = (blob: string) => {
    for (const m of blob.match(PHOTO_RE) ?? []) found.add(bigPhoto(m))
  }
  add(await grab())
  // Open the photo viewer to reach more than the hero image.
  const hero = page.locator('button[aria-label^="Photo of" i], button.aoRNLd, button[jsaction*="heroHeaderImage"]').first()
  if (found.size < maxImages && (await hero.count())) {
    await hero.click().catch(() => {})
    await sleep(2000)
    for (let i = 0; i < 6 && found.size < maxImages + 2; i++) {
      add(await grab())
      await page.mouse.wheel(0, 2000)
      await sleep(1000)
    }
    await page.keyboard.press('Escape').catch(() => {})
  }
  return [...found].slice(0, maxImages)
}

async function downloadPhotos(urls: string[], dir: string, slug: string): Promise<CourtImage[]> {
  const images: CourtImage[] = []
  for (const source of urls) {
    try {
      const res = await fetch(source)
      if (!res.ok) continue
      const webp = await toWebpUnder(Buffer.from(await res.arrayBuffer()))
      const file = photoFileName(webp)
      if (images.some((i) => i.file === file)) continue
      writeFileSync(join(dir, file), webp)
      images.push({ file, src: `/courts/${slug}/${file}`, source })
    } catch (e) {
      console.warn(`  ! photo failed: ${(e as Error).message}`)
    }
  }
  return images
}

let warnedThin = false
/** Google's banner text shows even when the data is complete, so judge by the data itself. */
function warnIfThin(s: { reviews: number | null; hours: Record<string, string> | null; photoUrls: string[] }) {
  const thin = isThinScrape({ reviews: s.reviews, hours: s.hours, photos: s.photoUrls.length })
  if (thin && !warnedThin) {
    warnedThin = true
    console.warn('! Google returned its reduced page (1 photo, no reviews). Try --headful, or wait and run again.')
  }
  return thin
}

/** --refresh: visit each existing court's Maps page again and update it in place (same slug). */
async function refresh(slugs: string[]) {
  const all = readIndex(COURTS_DIR).map((x) => x.slug)
  const targets = slugs.length ? slugs : all
  const bad = targets.filter((s) => !isValidSlug(s) || !existsSync(join(COURTS_DIR, s, 'meta.json')))
  if (bad.length) {
    console.error(`unknown court(s): ${bad.join(', ')}`)
    process.exit(1)
  }
  let index = readIndex(COURTS_DIR)
  const ctx = await openBrowser(!values.headful)
  const page = ctx.pages()[0] ?? (await ctx.newPage())
  let ok = 0
  try {
    for (const slug of targets) {
      const dir = join(COURTS_DIR, slug)
      const old = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')) as Court
      let s: Scraped | null = null
      try {
        s = await scrapePlace(page, old.mapsUrl, old)
      } catch (e) {
        console.log(`- ${slug}: ${(e as Error).message.split('\n')[0]} (kept as is)`)
        continue
      }
      if (!s) {
        console.log(`- ${slug}: page did not load (kept as is)`)
        continue
      }
      const limited = warnIfThin(s)
      const images = await downloadPhotos(s.photoUrls, dir, slug)
      const { photoUrls: _drop, ...fields } = s
      void _drop
      const next = refreshCourt(old, fields, images, new Date().toISOString(), { limited })
      writeFileSync(join(dir, 'meta.json'), JSON.stringify(next, null, 2) + '\n')
      // Remove photo files nothing refers to any more (their R2 copies are queued in r2.removed).
      const keep = new Set(next.images.map((i) => i.file))
      for (const f of readdirSync(dir)) if (f.endsWith('.webp') && !keep.has(f)) rmSync(join(dir, f))
      index = mergeIndex(index, [toIndexItem(next)])
      writeIndex(COURTS_DIR, index)
      ok++
      console.log(
        `~ ${slug} (${next.images.length} photos, ${next.reviews ?? '?'} reviews, ${Object.keys(next.hours ?? {}).length} days of hours)`,
      )
      await jitter()
    }
  } finally {
    await ctx.close()
  }
  console.log(`done: ${ok}/${targets.length} refreshed. Upload with \`bun run r2:courts upload\`.`)
}

type Known = { index: ReturnType<typeof readIndex>; known: Map<string, string>; knownIds: Map<string, string> }

/** Courts already saved (slug <-> placeId); also clears folders left by an interrupted run. */
function loadKnown(): Known {
  mkdirSync(COURTS_DIR, { recursive: true })
  const index = readIndex(COURTS_DIR)
  const known = new Map<string, string>() // slug -> placeId
  const knownIds = new Map<string, string>() // placeId -> slug
  for (const x of index) {
    const metaPath = join(COURTS_DIR, x.slug, 'meta.json')
    if (!existsSync(metaPath)) continue
    const m = JSON.parse(readFileSync(metaPath, 'utf8')) as Court
    known.set(m.slug, m.placeId)
    knownIds.set(m.placeId, m.slug)
  }
  for (const name of readdirSync(COURTS_DIR, { withFileTypes: true })) {
    if (name.isDirectory() && !existsSync(join(COURTS_DIR, name.name, 'meta.json'))) {
      rmSync(join(COURTS_DIR, name.name), { recursive: true, force: true })
    }
  }
  return { index, known, knownIds }
}

async function saveScraped(k: Known, s: Scraped, slug: string): Promise<number> {
  const dir = join(COURTS_DIR, slug)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const images = await downloadPhotos(s.photoUrls, dir, slug)
  const { photoUrls: _drop, ...rest } = s
  void _drop
  const court: Court = {
    slug,
    ...rest,
    city,
    province,
    thumbnail: images[0]?.src ?? null,
    images,
    scrapedAt: new Date().toISOString(),
    r2: { complete: false, files: {} },
  }
  writeFileSync(join(dir, 'meta.json'), JSON.stringify(court, null, 2) + '\n')
  // Index only after meta.json exists, so an interrupted run never lists a half-scraped court.
  k.index = mergeIndex(k.index, [toIndexItem(court)])
  writeIndex(COURTS_DIR, k.index)
  k.known.set(slug, s.placeId)
  k.knownIds.set(s.placeId, slug)
  return images.length
}

/** Name from a /maps/place/<Name>/ link, used when a place is not scraped. */
const nameFromLink = (href: string) => {
  const m = href.match(/\/maps\/place\/([^/]+)/)
  try {
    return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : href
  } catch {
    return m![1]
  }
}

const emit = (c: Candidate) => console.log(`@candidate ${JSON.stringify(c)}`)

/** --list: print every search result as `@candidate {json}` without saving anything. */
async function list() {
  const k = loadKnown()
  const deleted = loadDeleted()
  const ctx = await openBrowser(!values.headful)
  const page = ctx.pages()[0] ?? (await ctx.newPage())
  try {
    const links = await collectResultLinks(page, max)
    console.log(`found ${links.length} results for "${values.query} in ${searchPlace}"`)
    for (const href of links) {
      const pid = parsePlaceId(href)
      const base = { url: href, placeId: pid, name: nameFromLink(href), category: null, address: null, rating: null, reviews: null }
      if (pid && k.knownIds.has(pid)) {
        emit({ ...base, pickleball: true, status: 'saved', slug: k.knownIds.get(pid) })
        continue
      }
      if (pid && isDeleted(deleted, { placeId: pid })) {
        emit({ ...base, pickleball: false, status: 'deleted' })
        continue
      }
      let s: Scraped | null = null
      try {
        s = await scrapePlace(page, href, undefined, false)
      } catch (e) {
        emit({ ...base, pickleball: false, status: 'error', error: (e as Error).message.split('\n')[0] })
        continue
      }
      if (!s) {
        emit({ ...base, pickleball: false, status: 'error', error: 'no name/coords/place id' })
        continue
      }
      const slug = k.knownIds.get(s.placeId)
      emit({
        url: href,
        placeId: s.placeId,
        name: s.name,
        category: s.category,
        address: s.address,
        rating: s.rating,
        reviews: s.reviews,
        pickleball: isPickleball(s.name, s.category),
        status: slug ? 'saved' : isDeleted(deleted, { placeId: s.placeId }) ? 'deleted' : 'new',
        ...(slug ? { slug } : {}),
      })
      await jitter()
    }
  } finally {
    await ctx.close()
  }
  console.log('done: listed. Save each valid court.')
}

type SaveResult = { url: string; state: 'saved' | 'skipped' | 'failed'; slug?: string; msg?: string }
/** One `@result {json}` line per --url, so the debug page can match outcomes to places. */
const result = (r: SaveResult) => {
  console.log(r.state === 'saved' && r.msg !== 'already saved' ? `+ ${r.slug} saved` : `- ${r.state} ${r.url.slice(0, 80)}: ${r.msg ?? r.slug}`)
  console.log(`@result ${JSON.stringify(r)}`)
}

/** Save one place you confirmed. Skips it when it is already saved or was deleted. */
async function saveOne(page: Page, k: Known, deleted: ReturnType<typeof loadDeleted>, url: string): Promise<SaveResult> {
  const pid = parsePlaceId(url)
  if (pid && k.knownIds.has(pid)) return { url, state: 'saved', slug: k.knownIds.get(pid), msg: 'already saved' }
  if (pid && isDeleted(deleted, { placeId: pid })) return { url, state: 'skipped', msg: 'deleted' }
  const s = await scrapePlace(page, url)
  if (!s) return { url, state: 'failed', msg: 'no name/coords/place id' }
  if (k.knownIds.has(s.placeId)) return { url, state: 'saved', slug: k.knownIds.get(s.placeId), msg: 'already saved' }
  const slug = uniqueSlug(s.name, city, s.placeId, k.known)
  if (isDeleted(deleted, { slug, placeId: s.placeId })) return { url, state: 'skipped', msg: 'deleted' }
  warnIfThin(s)
  const photos = await saveScraped(k, s, slug)
  return { url, state: 'saved', slug, msg: `${photos} photos` }
}

/** --url (repeatable): save the places you confirmed, one browser for all of them. */
async function saveUrls(urls: string[]) {
  const k = loadKnown()
  const deleted = loadDeleted()
  const ctx = await openBrowser(!values.headful)
  const page = ctx.pages()[0] ?? (await ctx.newPage())
  let saved = 0
  try {
    for (const [i, url] of urls.entries()) {
      let r: SaveResult
      try {
        r = await saveOne(page, k, deleted, url)
      } catch (e) {
        r = { url, state: 'failed', msg: (e as Error).message.split('\n')[0] }
      }
      result(r)
      if (r.state === 'saved' && r.msg !== 'already saved') saved++
      if (i < urls.length - 1) await jitter()
    }
  } finally {
    await ctx.close()
  }
  console.log(`done: ${saved} saved of ${urls.length}`)
}

async function main() {
  const k = loadKnown()
  const deleted = loadDeleted()
  const ctx = await openBrowser(!values.headful)
  const page = ctx.pages()[0] ?? (await ctx.newPage())
  let added = 0
  try {
    // Over-fetch: the pickleball filter and skips drop some results.
    const links = await collectResultLinks(page, values['keep-all'] ? max : max * 2)
    console.log(`found ${links.length} results for "${values.query} in ${searchPlace}"`)
    for (const href of links) {
      if (added >= max) break
      const pid = parsePlaceId(href)
      if (pid && k.knownIds.has(pid)) {
        console.log(`- skip ${pid}: already scraped (use --refresh to update)`)
        continue
      }
      if (pid && isDeleted(deleted, { placeId: pid })) {
        console.log(`- skip ${pid}: deleted`)
        continue
      }
      let s: Scraped | null = null
      try {
        s = await scrapePlace(page, href)
      } catch (e) {
        console.log(`- skip ${href.slice(0, 80)}: ${(e as Error).message.split('\n')[0]}`)
        continue
      }
      if (!s) {
        console.log(`- skip ${href.slice(0, 80)}: no name/coords/place id`)
        continue
      }
      if (k.knownIds.has(s.placeId)) {
        console.log(`- skip ${s.name}: already scraped (use --refresh to update)`)
        continue
      }
      warnIfThin(s)
      if (!values['keep-all'] && !isPickleball(s.name, s.category)) {
        console.log(`- skip ${s.name}: not pickleball (${s.category ?? 'no category'})`)
        continue
      }
      const slug = uniqueSlug(s.name, city, s.placeId, k.known)
      if (isDeleted(deleted, { slug, placeId: s.placeId })) {
        console.log(`- skip ${s.name}: deleted`)
        continue
      }
      console.log(`+ ${slug} (${await saveScraped(k, s, slug)} photos)`)
      added++
      await jitter()
    }
  } finally {
    await ctx.close()
  }
  console.log(`done: ${added} added, ${k.index.length} in index`)
}

if (values.refresh) await refresh(positionals)
else if (values.list) await list()
else if (values.url?.length) await saveUrls(values.url)
else await main()
