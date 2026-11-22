import { describe, expect, test } from 'vitest'
import { courtJsonLd, homePage, jsonLdScript, legalPage, llmsTxt, sitemapXml } from '../seo-body.ts'
import type { Paddle } from '../src/types/paddle.ts'
import type { CourtIndexItem } from '../src/types/court.ts'
import { makeCourt } from './fixtures/court.ts'

describe('courtJsonLd', () => {
  test('omits keys without data', () => {
    const ld = courtJsonLd(makeCourt({ rating: null, reviews: null, phone: null, hours: null })) as Record<string, unknown>
    expect(ld['@type']).toBe('SportsActivityLocation')
    expect(ld).not.toHaveProperty('aggregateRating')
    expect(ld).not.toHaveProperty('telephone')
    expect(ld).not.toHaveProperty('openingHoursSpecification')
  })
  test('absolute urls', () => {
    const ld = courtJsonLd(makeCourt()) as { url: string; image: string[] }
    expect(ld.url).toBe('https://events-ph.com/courts/bgc-hub')
    expect(ld.image[0]).toBe('https://events-ph.com/courts/bgc-hub/1.webp')
  })
  test('script tag cannot be broken out of', () => {
    const html = jsonLdScript(courtJsonLd(makeCourt({ name: 'A </script><b>' })))
    expect(html.match(/<\/script>/g)).toHaveLength(1)
  })
})

test('sitemapXml', () => {
  expect(sitemapXml(['a'])).toContain('<loc>https://events-ph.com/courts/a</loc>')
  expect(sitemapXml([])).toContain('<loc>https://events-ph.com/privacy</loc>')
  expect(sitemapXml([])).toContain('<loc>https://events-ph.com/terms</loc>')
  expect(sitemapXml([])).toContain('<loc>https://events-ph.com/paddles</loc>')
})
test('prebuilt homepage replaces the city section with six distinct paddle brands', () => {
  const paddles: Paddle[] = ['A', 'A', 'B', 'C', 'D', 'E', 'F', 'G'].map((brand, i) => ({ id: `p${i}`, brand, model: `Model ${i}`, originalPrice: 1, currency: 'USD', exchangeRateToPhp: 1, pricePhp: 25, specs: '', productReference: 'Catalog', sourceUrl: 'https://example.com' }))
  const html = homePage('<html><head><title>x</title></head><body><div id="root"></div></body></html>', [], paddles)
  expect(html).toContain('<h2>Popular Paddles</h2>')
  expect(html).toContain('Model 0')
  expect(html).toContain('Model 6')
  expect(html).not.toContain('Model 1')
  expect(html).not.toContain('Model 7')
  expect(html).not.toContain('Courts by city')
})
test.each(['privacy', 'terms'] as const)('prebuilt %s page has its own canonical and policy content', (page) => {
  const html = legalPage('<html><head><title>x</title></head><body><div id="root"></div></body></html>', page)
  expect(html).toContain(`rel="canonical" href="https://events-ph.com/${page}"`)
  expect(html).toContain(page === 'privacy' ? '<h2>Information We Collect</h2>' : '<h2>Use License</h2>')
  expect(html).toContain('June 2026')
  expect(html).not.toContain('Page not found')
})

import { courtPage } from '../seo-body.ts'
import { toIndexItem } from '../scripts/lib/courtsIndex.ts'

test('prebuilt page lists courts within 5 km', () => {
  const here = makeCourt({ slug: 'here', name: 'Here', coordinates: { lat: 14.55, lng: 121.05 } })
  const near = toIndexItem(makeCourt({ slug: 'near', name: 'Near Court', coordinates: { lat: 14.56, lng: 121.05 } }))
  const far = toIndexItem(makeCourt({ slug: 'far', name: 'Far Court', coordinates: { lat: 15.5, lng: 121.05 } }))
  const html = courtPage('<html><head><title>x</title></head><body><div id="root"></div></body></html>', here, [toIndexItem(here), near, far])
  expect(html).toContain('<h2>Around Here</h2>')
  expect(html).toContain('<a href="/courts/near">Near Court</a> — 1.1 km away')
  expect(html).not.toContain('Far Court')
})

test('llmsTxt lists courts before the Optional section', () => {
  const base = '# Site\n\n## Pages\n\n- [Home](https://events-ph.com/)\n\n## Optional\n\n- [Terms](https://events-ph.com/terms)\n'
  const court = { slug: 'a-court', name: 'A [Court]', city: 'Cebu' } as CourtIndexItem
  const out = llmsTxt(base, [court])
  expect(out).toContain('- [A \\[Court\\]](https://events-ph.com/courts/a-court): Cebu')
  expect(out.indexOf('## Courts')).toBeLessThan(out.indexOf('## Optional'))
  expect(llmsTxt(base, [])).toBe(base)
})
