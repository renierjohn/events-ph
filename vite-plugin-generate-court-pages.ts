import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Plugin } from 'vite'
import { courtPage, homePage, listPage, sitemapXml } from './seo-body.ts'
import { SITE_URL } from './src/data/seo.ts'
import type { Court } from './src/types/court.ts'
import { toIndexItem } from './scripts/lib/courtsIndex.ts'
import { isDeleted, loadDeleted, type Deleted } from './scripts/lib/deleted.ts'

const COURTS = resolve('public/courts')

export function isPublishable(c: Court, deleted: Deleted): boolean {
  return c.r2?.complete === true && !isDeleted(deleted, { slug: c.slug, placeId: c.placeId })
}

function publishedCourts(): Court[] {
  if (!existsSync(COURTS)) return []
  const deleted = loadDeleted()
  return readdirSync(COURTS, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(COURTS, d.name, 'meta.json')))
    .map((d) => JSON.parse(readFileSync(join(COURTS, d.name, 'meta.json'), 'utf8')) as Court)
    .filter((c) => isPublishable(c, deleted))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Writes dist/courts/<slug>.html, dist/courts/index.html, sitemap.xml, robots.txt and redirects.json. */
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
      const courts = publishedCourts()
      mkdirSync(join(outDir, 'courts'), { recursive: true })
      for (const c of courts) writeFileSync(join(outDir, 'courts', `${c.slug}.html`), courtPage(template, c))
      writeFileSync(join(outDir, 'courts', 'index.html'), listPage(template, courts.map(toIndexItem)))
      // index.html stays a clean SPA shell (the worker serves it for 404s); the home page gets its own file.
      writeFileSync(join(outDir, 'home.html'), homePage(template, courts.map(toIndexItem)))
      writeFileSync(join(outDir, 'sitemap.xml'), sitemapXml(courts.map((c) => c.slug)))
      writeFileSync(join(outDir, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`)
      const redirects = Object.fromEntries(loadDeleted().items.map((x) => [x.slug, '/courts']))
      writeFileSync(join(outDir, 'redirects.json'), JSON.stringify(redirects))
      console.log(`generate-court-pages: ${courts.length} court page(s)`)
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
      const dir = join(outDir, 'courts')
      if (!existsSync(dir)) return
      for (const d of readdirSync(dir, { withFileTypes: true })) {
        if (d.isDirectory() || d.name === 'index.json') rmSync(join(dir, d.name), { recursive: true, force: true })
      }
    },
  }
}
