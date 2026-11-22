// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../src/App.tsx'
import { parseFireLab } from '../src/data/firelab.ts'
import { fireLabArticlePage, fireLabListPage, sitemapXml } from '../seo-body.ts'

const raw = readFileSync(resolve('public/firelab.json'), 'utf8')
const FIRELAB_ARTICLES = parseFireLab(JSON.parse(raw))
beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => new Response(raw))) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const template = '<html><head><title>x</title></head><body><div id="root"></div></body></html>'

test('FireLab is in the main menu right after Home', () => {
  render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
  const links = within(screen.getByRole('navigation', { name: 'Main navigation' })).getAllByRole('link').map(a => a.textContent)
  expect(links.slice(0, 2)).toEqual(['Home', 'FireLab'])
})

test('/firelab lists every guide with a link to its detail page', async () => {
  render(<MemoryRouter initialEntries={['/firelab']}><App /></MemoryRouter>)
  expect(await screen.findByRole('heading', { level: 1, name: 'FireLab' })).toBeTruthy()
  const list = await screen.findByRole('list', { name: 'FireLab guides' })
  for (const a of FIRELAB_ARTICLES) expect(within(list).getByRole('link', { name: a.title }).getAttribute('href')).toBe(`/firelab/${a.slug}`)
})

test('/firelab/<slug> shows the article, section navigation and related guides', async () => {
  const [article, other] = FIRELAB_ARTICLES
  render(<MemoryRouter initialEntries={[`/firelab/${article.slug}`]}><App /></MemoryRouter>)
  expect(await screen.findByRole('heading', { level: 1, name: article.title })).toBeTruthy()
  expect(document.title).toBe(`${article.title} | FireLab`)
  const jump = within(screen.getByRole('navigation', { name: 'On this page' })).getByRole('link', { name: article.sections[0].title })
  expect(document.getElementById(jump.getAttribute('href')!.slice(1))).toBeTruthy()
  expect(within(screen.getByRole('navigation', { name: 'More FireLab guides' })).getByRole('link', { name: new RegExp(other.title) }).getAttribute('href')).toBe(`/firelab/${other.slug}`)
})

test('unknown FireLab slug shows the 404 page', async () => {
  render(<MemoryRouter initialEntries={['/firelab/nope']}><App /></MemoryRouter>)
  expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy()
})

test('firelab.json covers playing, scoring and shoes, each with its own animation', () => {
  expect(FIRELAB_ARTICLES.map(a => [a.slug, a.animation])).toEqual([
    ['how-to-play-pickleball', 'rally'], ['how-to-score-pickleball', 'scoring'], ['pickleball-shoes-guide', 'shoes'], ['pickleball-basic-strategy', 'strategy'], ['what-is-dupr-rating', 'dupr'],
    ['does-paddle-matter-playing-style', 'paddle'], ['pickleball-terms-glossary', 'erne'],
    ['start-pickleball-no-sports-background', 'starter'], ['pickleball-safety-avoid-injuries', 'safety'],
  ])
})

test('parseFireLab rejects bad data', () => {
  expect(() => parseFireLab({})).toThrow()
  expect(() => parseFireLab([{ ...FIRELAB_ARTICLES[0], animation: 'nope' }])).toThrow()
  expect(() => parseFireLab([FIRELAB_ARTICLES[0], FIRELAB_ARTICLES[0]])).toThrow(/Duplicate/)
  expect(() => parseFireLab([{ ...FIRELAB_ARTICLES[0], sections: [{ id: 'x', title: 'X', content: [{ tag: 'script', children: [] }] }] }])).toThrow()
})

test('article page shows its animation; list cards show a decorative preview', async () => {
  render(<MemoryRouter initialEntries={['/firelab/how-to-score-pickleball']}><App /></MemoryRouter>)
  expect(await screen.findByRole('img', { name: /scoreboard/ })).toBeTruthy()
  cleanup()
  const { container } = render(<MemoryRouter initialEntries={['/firelab']}><App /></MemoryRouter>)
  await screen.findByRole('list', { name: 'FireLab guides' })
  expect(container.querySelectorAll('.firelab-card .fl-anim[aria-hidden="true"]').length).toBe(9)
  // Card previews stay still until the card is hovered or focused (WCAG 2.2.2).
  expect(container.querySelectorAll('.firelab-card .fl-anim.fl-paused').length).toBe(9)
})

test('FireLab shows an error when the JSON fails to load', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })))
  render(<MemoryRouter initialEntries={['/firelab']}><App /></MemoryRouter>)
  expect((await screen.findByRole('alert')).textContent).toMatch(/couldn’t load/)
})

test('prebuilt FireLab pages and sitemap', () => {
  const list = fireLabListPage(template, FIRELAB_ARTICLES)
  expect(list).toContain('rel="canonical" href="https://events-ph.com/firelab"')
  for (const a of FIRELAB_ARTICLES) expect(list).toContain(`href="/firelab/${a.slug}"`)
  const article = FIRELAB_ARTICLES[1]
  const html = fireLabArticlePage(template, article, FIRELAB_ARTICLES)
  expect(html).toContain(`rel="canonical" href="https://events-ph.com/firelab/${article.slug}"`)
  expect(html).toContain(`<h2>${article.sections[0].title}</h2>`)
  expect(html).toContain('"@type":"Article"')
  const sitemap = sitemapXml([], FIRELAB_ARTICLES.map(a => a.slug))
  expect(sitemap).toContain('<loc>https://events-ph.com/firelab</loc>')
  for (const a of FIRELAB_ARTICLES) expect(sitemap).toContain(`<loc>https://events-ph.com/firelab/${a.slug}</loc>`)
})

test('article animation can be paused and resumed', async () => {
  render(<MemoryRouter initialEntries={['/firelab/pickleball-basic-strategy']}><App /></MemoryRouter>)
  const img = await screen.findByRole('img', { name: /third shot drop/ })
  const pause = screen.getByRole('button', { name: 'Pause animation' })
  expect(img.classList.contains('fl-paused')).toBe(false)
  fireEvent.click(pause)
  expect(img.classList.contains('fl-paused')).toBe(true)
  expect(screen.getByRole('button', { name: 'Play animation' }).getAttribute('aria-pressed')).toBe('true')
})

test('article pages are marked up as articles for search and sharing', () => {
  const article = FIRELAB_ARTICLES.find(a => a.slug === 'pickleball-basic-strategy')!
  const html = fireLabArticlePage(template, article, FIRELAB_ARTICLES)
  expect(html).toContain('<meta property="og:type" content="article">')
  expect(html).toContain('<meta property="article:published_time" content="2026-11-22">')
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]))
  const art = ld.find(d => d['@type'] === 'Article')
  expect(art).toMatchObject({ headline: article.title, datePublished: '2026-11-22', dateModified: '2026-11-22', image: { '@type': 'ImageObject' } })
  expect(art.wordCount).toBeGreaterThan(300)
  expect(fireLabListPage(template, FIRELAB_ARTICLES)).toContain('<meta property="og:type" content="website">')
})
