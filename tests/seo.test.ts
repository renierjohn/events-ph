import { afterEach, describe, expect, test } from 'vitest'
import { courtJsonLd, courtPage, homePage, jsonLdScript, legalPage, listPage, llmsTxt, paddlesPage, setImageInfo, sitemapXml } from '../seo-body.ts'
import { auditHtml } from '../scripts/lib/seo-audit.ts'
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

const TPL = '<html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>x</title></head><body><div id="root"></div></body></html>'

describe('share image tags', () => {
  afterEach(() => setImageInfo(() => null))

  test('home: banner with build-time size, alt = page title', () => {
    setImageInfo((src) => (src === '/images/banner.png' ? { width: 1200, height: 630, type: 'image/png' } : null))
    const html = homePage(TPL, [])
    for (const tag of [
      '<meta property="og:image" content="https://events-ph.com/images/banner.png">',
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      '<meta property="og:image:type" content="image/png">',
      '<meta property="og:image:alt" content="Pickleball Courts in the Philippines | Events PH">',
      '<meta name="twitter:image" content="https://events-ph.com/images/banner.png">',
      '<meta name="twitter:image:alt" content="Pickleball Courts in the Philippines | Events PH">',
      '<meta name="twitter:card" content="summary_large_image">',
      'max-image-preview:large',
    ]) expect(html).toContain(tag)
    expect(html).toContain('"@type":"SearchAction"')
    expect(html).toContain('"urlTemplate":"https://events-ph.com/search?q={search_term_string}"')
    expect(html).toContain('"width":1200,"height":630')
  })

  test('court: alt = court name, size from its photo', () => {
    setImageInfo(() => ({ width: 1600, height: 900, type: 'image/webp' }))
    const c = makeCourt({ name: 'Ace & Co Court' })
    const html = courtPage(TPL, c)
    expect(html).toContain('<meta property="og:image:alt" content="Ace &amp; Co Court">')
    expect(html).toContain('<meta property="og:image:type" content="image/webp">')
    expect(html).toContain('<meta property="og:image:width" content="1600">')
  })

  test('unknown size: no width/height/type tags, alt still set', () => {
    const html = listPage(TPL, [])
    expect(html).toContain('<meta property="og:image" content="https://events-ph.com/images/courts-banner.png">')
    expect(html).toContain('<meta property="og:image:alt" content="Pickleball Courts in the Philippines | Events PH">')
    expect(html).not.toContain('og:image:width')
  })

  test('paddles: crawlable page with its own share image', () => {
    const paddles: Paddle[] = [{ id: 'p1', brand: 'Selkirk', model: 'OMNI', originalPrice: 1, currency: 'PHP', exchangeRateToPhp: 1, pricePhp: 18989, specs: 'Core: 16mm', productReference: '', sourceUrl: 'https://example.com' }]
    const html = paddlesPage(TPL, paddles)
    expect(html).toContain('<link rel="canonical" href="https://events-ph.com/paddles">')
    expect(html).toContain('<meta property="og:image" content="https://events-ph.com/images/paddles-banner.png">')
    expect(html).toContain('<meta property="og:image:alt" content="Pickleball Paddles: Compare Prices &amp; Specs | Events PH">')
    expect(html).toContain('<h2>OMNI</h2>')
    expect(html).toContain('"@type":"CollectionPage"')
    expect(auditHtml(html, 'https://events-ph.com/paddles').filter((i) => i.level === 'error')).toEqual([])
  })
})

describe('city pages', async () => {
  const { cityPage, sitemapXml, listPage, courtPage, llmsTxt } = await import('../seo-body.ts')
  const { groupCities } = await import('../src/data/cities.ts')
  const week = (v: string) => Object.fromEntries(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(d => [d, v]))
  const item = (slug: string, name: string, rating: number, hours?: string) => ({ slug, name, rating, reviews: 20, city: 'Cebu City', province: 'Cebu', coordinates: { lat: 10.3, lng: 123.9 }, thumbnail: null, address: `${name} St, Cebu City, 6000 Cebu`, ...(hours ? { hours: week(hours) } : {}) })
  const items = [item('a', 'Smash', 4.8, '6 PM to 12 AM'), item('b', 'Rally', 4.2, 'Open 24 hours'), item('c', 'Dink', 3.9)]
  const cities = groupCities(items)
  const template = '<html><head><title>x</title><meta name="description" content="x"></head><body><div id="root"></div></body></html>'

  test('renders title, canonical, lists, FAQ and structured data', () => {
    const html = cityPage(template, cities[0], cities)
    expect(html).toContain('<title>Pickleball Courts in Cebu (3) | Events PH</title>')
    expect(html).toContain('<link rel="canonical" href="https://events-ph.com/courts/city/cebu">')
    expect(html).toContain('<h1>Pickleball Courts in Cebu</h1>')
    expect(html).toContain('<a href="/courts/a">Smash</a> — 4.8★ (20 reviews) · Daily 6 PM to 12 AM')
    expect(html).toContain('Courts open late in Cebu')
    expect(html).toContain('24-hour courts in Cebu')
    expect(html).toContain('Is there a 24-hour pickleball court in Cebu?')
    for (const type of ['"@type":"CollectionPage"', '"@type":"FAQPage"', '"@type":"BreadcrumbList"', '"@type":"SportsActivityLocation"']) expect(html).toContain(type)
  })
  test('sitemap, list page, court breadcrumb and llms.txt link city pages', () => {
    expect(sitemapXml(['a'], [], ['cebu'])).toContain('<loc>https://events-ph.com/courts/city/cebu</loc>')
    expect(listPage(template, items, cities)).toContain('<a href="/courts/city/cebu">Pickleball courts in Cebu</a> (3)')
    expect(llmsTxt('# x\n', items, cities)).toContain('- [Pickleball courts in Cebu](https://events-ph.com/courts/city/cebu): 3 courts, Cebu')
    const court = { ...items[0], placeId: 'p', category: null, phone: null, website: null, plusCode: null, hours: null, mapsUrl: 'https://maps.google.com', images: [], scrapedAt: '', r2: { complete: true, files: {} } }
    const html = courtPage(template, court, items, new Set(['cebu']))
    expect(html).toContain('<a href="/courts">Courts</a> › <a href="/courts/city/cebu">Cebu</a>')
    expect(html).toContain('"name":"Cebu","item":"https://events-ph.com/courts/city/cebu"')
  })
})
