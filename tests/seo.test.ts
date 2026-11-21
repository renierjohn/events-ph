import { describe, expect, test } from 'vitest'
import { courtJsonLd, jsonLdScript, sitemapXml } from '../seo-body.ts'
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
})
