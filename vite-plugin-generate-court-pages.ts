import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'
import { cityPage, courtPage, fireLabArticlePage, fireLabListPage, homePage, legalPage, listPage, llmsTxt, paddlesPage, setImageInfo, sitemapXml } from './seo-body.ts'
import { imageFileInfo } from './scripts/lib/imageSize.ts'
import { SITE_URL } from './src/data/seo.ts'
import { parseFireLab } from './src/data/firelab.ts'
import type { Court } from './src/types/court.ts'
import { toIndexItem } from './scripts/lib/courtsIndex.ts'
import { isDeleted, loadDeleted, type Deleted } from './scripts/lib/deleted.ts'
import { readPaddles } from './scripts/lib/paddles.ts'
import { groupCities } from './src/data/cities.ts'

const COURTS = resolve('public/courts')

/** Production builds only include courts uploaded to R2. `includePending` is for local previews. */
export function isPublishable(c: Court, deleted: Deleted, includePending = false): boolean {
  return (includePending || c.r2?.complete === true) && !isDeleted(deleted, { slug: c.slug, placeId: c.placeId })
}

function localCourts(): Court[] {
  if (!existsSync(COURTS)) return []
  return readdirSync(COURTS, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(COURTS, d.name, 'meta.json')))
    .map((d) => JSON.parse(readFileSync(join(COURTS, d.name, 'meta.json'), 'utf8')) as Court)
    .sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * og:image size for a site path, read from the file header at build time. Court photos live on R2 in production,
 * but the build machine has the same files in public/courts (that's where court data is read from).
 */
export function publicImageInfo(publicDir: string) {
  const cache = new Map<string, ReturnType<typeof imageFileInfo>>()
  return (src: string) => {
    if (!src.startsWith('/') || src.includes('..')) return null
    if (!cache.has(src)) {
      const info = imageFileInfo(join(publicDir, src))
      if (!info) console.warn(`generate-court-pages: can't read image size of ${src}; og:image:width/height omitted`)
      cache.set(src, info)
    }
    return cache.get(src)!
  }
}

/** Writes dist/courts/<slug>.html, dist/courts/index.html, sitemap.xml, robots.txt, llms.txt and redirects.json. */
export function generateCourtPages(): Plugin {
  let outDir = 'dist'
  return {
    name: 'generate-court-pages',
    apply: 'build',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      const template = readFileSync(join(outDir, 'index.html'), 'utf8')
      setImageInfo(publicImageInfo(resolve('public')))
      const includePending = process.env.INCLUDE_PENDING === '1'
      const deleted = loadDeleted()
      const all = localCourts()
      const courts = all.filter((c) => isPublishable(c, deleted, includePending))
      const pending = all.filter((c) => !c.r2?.complete && !isDeleted(deleted, { slug: c.slug, placeId: c.placeId }))
      mkdirSync(join(outDir, 'courts'), { recursive: true })
      const items = courts.map(toIndexItem)
      const cities = groupCities(items)
      const citySlugs = new Set(cities.map((c) => c.slug))
      for (const c of courts) writeFileSync(join(outDir, 'courts', `${c.slug}.html`), courtPage(template, c, items, citySlugs))
      writeFileSync(join(outDir, 'courts', 'index.html'), listPage(template, items, cities))
      // City pages: /courts/city/<slug> (see src/data/cities.ts).
      mkdirSync(join(outDir, 'courts', 'city'), { recursive: true })
      for (const city of cities) writeFileSync(join(outDir, 'courts', 'city', `${city.slug}.html`), cityPage(template, city, cities))
      // index.html stays a clean SPA shell (the worker serves it for 404s); the home page gets its own file.
      writeFileSync(join(outDir, 'home.html'), homePage(template, courts.map(toIndexItem), readPaddles(resolve('public/paddle.json'))))
      writeFileSync(join(outDir, 'paddles.html'), paddlesPage(template, readPaddles(resolve('public/paddle.json'))))
      const fireLab = parseFireLab(JSON.parse(readFileSync(resolve('public/firelab.json'), 'utf8')))
      mkdirSync(join(outDir, 'firelab'), { recursive: true })
      writeFileSync(join(outDir, 'firelab', 'index.html'), fireLabListPage(template, fireLab))
      for (const article of fireLab) writeFileSync(join(outDir, 'firelab', `${article.slug}.html`), fireLabArticlePage(template, article, fireLab))
      writeFileSync(join(outDir, 'privacy.html'), legalPage(template, 'privacy'))
      writeFileSync(join(outDir, 'terms.html'), legalPage(template, 'terms'))
      writeFileSync(join(outDir, 'sitemap.xml'), sitemapXml(courts.map((c) => c.slug), fireLab.map((a) => a.slug), cities.map((c) => c.slug)))
      writeFileSync(join(outDir, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`)
      writeFileSync(join(outDir, 'llms.txt'), llmsTxt(readFileSync(resolve('public/llms.txt'), 'utf8'), items, cities))
      const redirects = Object.fromEntries(loadDeleted().items.map((x) => [x.slug, '/courts']))
      writeFileSync(join(outDir, 'redirects.json'), JSON.stringify(redirects))
      console.log(`generate-court-pages: ${courts.length} court page(s), ${cities.length} city page(s)${includePending ? ' (INCLUDE_PENDING=1: not for deploy)' : ''}`)
      if (!includePending && pending.length)
        console.log(
          `generate-court-pages: skipped ${pending.length} court(s) not uploaded to R2 ` +
            `(run \`bun run r2:courts upload\`, or preview locally with INCLUDE_PENDING=1)`,
        )
    },
  }
}

/** Court data and photos live on R2, so drop the copies Vite made from public/ (unless KEEP_COURTS=1). */
export function excludePublicCourts(): Plugin {
  let outDir = 'dist'
  return {
    name: 'exclude-public-courts',
    apply: 'build',
    enforce: 'post',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      if (process.env.KEEP_COURTS === '1') return
      // The published paddle catalog is served from R2; avoid a stale bundled fallback.
      for (const file of ['paddle.json', 'misspell.json']) if (existsSync(join(outDir, file))) rmSync(join(outDir, file))
      const paddleImages = join(outDir, 'paddles')
      if (existsSync(paddleImages)) rmSync(paddleImages, { recursive: true, force: true })
      const dir = join(outDir, 'courts')
      if (!existsSync(dir)) return
      for (const d of readdirSync(dir, { withFileTypes: true })) {
        // courts/city/ holds the generated city pages, not R2 court data.
        if ((d.isDirectory() && d.name !== 'city') || d.name === 'index.json') rmSync(join(dir, d.name), { recursive: true, force: true })
      }
    },
  }
}
