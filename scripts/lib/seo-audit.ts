import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { SITE_URL } from '../../src/data/seo.ts'

export type Issue = { level: 'error' | 'warn' | 'info'; code: string; msg: string }
export type PageAudit = { path: string; url: string; scope: 'home' | 'list' | 'court'; issues: Issue[] }

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'))?.[1] ?? null
const metaContent = (html: string, key: string, by = 'name') => {
  for (const t of html.match(/<meta\b[^>]*>/gi) ?? []) if (attr(t, by)?.toLowerCase() === key) return attr(t, 'content')
  return null
}
const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&')

/** Checks one built HTML page. Codes follow FILE_STRUCTURE.md §6. */
export function auditHtml(html: string, expectedCanonical: string): Issue[] {
  const out: Issue[] = []
  const add = (level: Issue['level'], code: string, msg: string) => out.push({ level, code, msg })
  const head = html.split(/<\/head>/i)[0] ?? ''
  const body = html.split(/<body[^>]*>/i)[1] ?? ''

  const title = decode(head.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '')
  if (!title) add('error', 'title', 'Missing <title>')
  else if (title.length > 65) add('warn', 'title-long', `Title is ${title.length} chars (max 65)`)
  else if (title.length < 25) add('warn', 'title-short', `Title is ${title.length} chars (min 25)`)

  const desc = decode(metaContent(head, 'description') ?? '')
  if (!desc) add('error', 'desc', 'Missing meta description')
  else if (desc.length > 160) add('warn', 'desc-long', `Description is ${desc.length} chars (max 160)`)
  else if (desc.length < 70) add('warn', 'desc-short', `Description is ${desc.length} chars (min 70)`)

  const canonTags = (head.match(/<link\b[^>]*rel="canonical"[^>]*>/gi) ?? []).map((t) => attr(t, 'href'))
  if (!canonTags.length) add('error', 'canonical', 'Missing canonical link')
  else if (canonTags.length > 1) add('error', 'canonical-dup', 'More than one canonical link')
  else if (canonTags[0] !== expectedCanonical) add('warn', 'canonical-mismatch', `Canonical ${canonTags[0]} ≠ ${expectedCanonical}`)

  if (/noindex/i.test(metaContent(head, 'robots') ?? '')) add('error', 'noindex', 'Page is marked noindex')
  if (!metaContent(head, 'viewport')) add('error', 'viewport', 'Missing viewport meta')

  const ogImage = metaContent(head, 'og:image', 'property')
  if (!ogImage) add('error', 'og-image-missing', 'Missing og:image')
  else if (!/^https?:\/\//.test(ogImage)) add('error', 'og-image-abs', `og:image is not absolute: ${ogImage}`)
  const ogUrl = metaContent(head, 'og:url', 'property')
  if (ogUrl && canonTags[0] && ogUrl !== canonTags[0]) add('warn', 'og-url', 'og:url differs from canonical')

  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)) {
    try {
      const d = JSON.parse(m[1]) as { '@type'?: unknown }
      if (!d['@type']) add('warn', 'jsonld-type', 'JSON-LD block without @type')
    } catch {
      add('error', 'jsonld-invalid', 'JSON-LD does not parse')
    }
  }

  for (const t of body.match(/<img\b[^>]*>/gi) ?? []) if (attr(t, 'alt') === null) add('error', 'img-alt', `Image without alt: ${attr(t, 'src')}`)

  const levels = [...body.matchAll(/<h([1-6])\b/gi)].map((m) => Number(m[1]))
  const h1s = levels.filter((l) => l === 1).length
  if (h1s !== 1) add('warn', 'h1', `${h1s} h1 elements (want 1)`)
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] > levels[i - 1] + 1) {
      add('warn', 'heading-skip', `Heading jumps from h${levels[i - 1]} to h${levels[i]}`)
      break
    }
  }
  if (!/<html[^>]*\blang="/i.test(html)) add('warn', 'lang', 'Missing <html lang>')

  const text = body.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  if (text.length < 300) add('info', 'thin', `Only ${text.length} chars of crawler text`)
  return out
}

/** Audits dist/index.html, dist/courts/index.html and every dist/courts/<slug>.html. */
export function auditDist(dir: string): PageAudit[] {
  const pages: Array<Omit<PageAudit, 'issues'>> = [
    { path: 'index.html', url: `${SITE_URL}/`, scope: 'home' },
    { path: 'courts/index.html', url: `${SITE_URL}/courts`, scope: 'list' },
  ]
  const courts = join(dir, 'courts')
  if (existsSync(courts))
    for (const f of readdirSync(courts).sort())
      if (f.endsWith('.html') && f !== 'index.html')
        pages.push({ path: `courts/${f}`, url: `${SITE_URL}/courts/${f.slice(0, -5)}`, scope: 'court' })
  return pages
    .filter((p) => existsSync(join(dir, p.path)))
    .map((p) => ({ ...p, issues: auditHtml(readFileSync(join(dir, p.path), 'utf8'), p.url) }))
}
