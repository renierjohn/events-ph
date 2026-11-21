import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { courtPage } from '../seo-body.ts'
import { auditHtml } from '../scripts/lib/seo-audit.ts'
import { makeCourt } from './fixtures/court.ts'

const TEMPLATE = readFileSync('index.html', 'utf8')
const URL = 'https://events-ph.com/courts/bgc-hub'
const page = () => courtPage(TEMPLATE, makeCourt())
const codes = (html: string) => auditHtml(html, URL).map((i) => i.code)
const errors = (html: string) => auditHtml(html, URL).filter((i) => i.level === 'error')

describe('auditHtml', () => {
  test('generated court page has no errors', () => expect(errors(page())).toEqual([]))
  test('missing canonical', () => expect(codes(page().replace(/<link rel="canonical"[^>]*>/, ''))).toContain('canonical'))
  test('img without alt', () => expect(codes(page().replace('</main>', '<img src="x"></main>'))).toContain('img-alt'))
  test('long title', () =>
    expect(codes(page().replace(/<title>.*?<\/title>/, `<title>${'x'.repeat(70)}</title>`))).toContain('title-long'))
  test('broken json-ld', () =>
    expect(codes(page().replace('</head>', '<script type="application/ld+json">{nope</script></head>'))).toContain('jsonld-invalid'))
  test('heading skip', () => expect(codes(page().replace('</main>', '<h3>x</h3></main>').replace(/<h2>FAQ<\/h2>/, ''))).toContain('heading-skip'))
  test('noindex is an error', () =>
    expect(codes(page().replace('</head>', '<meta name="robots" content="noindex"></head>'))).toContain('noindex'))
})
