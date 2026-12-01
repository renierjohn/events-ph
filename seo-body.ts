import { courtDescription, courtFaq, hoursSummary } from './src/data/courtFaq.ts'
import { courtsWithin, distanceLabel } from './src/data/courts.ts'
import { LIST_TITLE, SITE_NAME, SITE_URL, courtTitle } from './src/data/seo.ts'
import type { Court, CourtIndexItem } from './src/types/court.ts'
import { safeUrl } from './scripts/lib/maps.ts'
import { LEGAL_PAGES, type LegalNode, type LegalPageId } from './src/data/legal.ts'
import { FIRELAB_DESCRIPTION, FIRELAB_TITLE, fireLabTitle, type FireLabArticle } from './src/data/firelab.ts'
import { paddleImageSrc, paddleSourceUrl, selectFeaturedPaddles } from './src/data/paddles.ts'
import { FACETS, facetCounts, indexPaddles } from './src/data/paddleFacets.ts'
import type { Paddle } from './src/types/paddle.ts'
import { cityFacts, cityFaq, cityPath, citySlug, courtLocality, hoursLine, relatedCities, type City } from './src/data/cities.ts'
import { fitDescription } from './src/data/courtFaq.ts'

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const abs = (path: string) => (path.startsWith('http') ? path : SITE_URL + path)
export const fireLabUrl = (slug: string) => `${SITE_URL}/firelab/${slug}`
export const courtUrl = (slug: string) => `${SITE_URL}/courts/${slug}`
export const cityUrl = (slug: string) => SITE_URL + cityPath(slug)

export function jsonLdScript(data: unknown): string {
  const json = JSON.stringify(data).replace(/</g, '\\u003c')
  return `<script type="application/ld+json">${json}</script>`
}

function to24(h: string, m: string | undefined, ap: string | undefined): string | null {
  let hour = Number(h)
  if (hour > 12 || (!ap && hour > 23)) return null
  if (ap?.toUpperCase() === 'PM' && hour < 12) hour += 12
  if (ap?.toUpperCase() === 'AM' && hour === 12) hour = 0
  return `${String(hour).padStart(2, '0')}:${m ?? '00'}`
}

/** "6 AM–10 PM", "6 AM to 2 AM", "Open 24 hours". Returns null for "Closed" or anything unparseable. */
export function parseRange(s: string): { opens: string; closes: string } | null {
  if (/open 24 hours/i.test(s)) return { opens: '00:00', closes: '23:59' }
  const m = s.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?\s*(?:–|-|to)\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i)
  if (!m) return null
  const opens = to24(m[1], m[2], m[3] ?? m[6])
  const closes = to24(m[4], m[5], m[6])
  return opens && closes ? { opens, closes } : null
}

export function courtJsonLd(c: Court): object {
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'SportsActivityLocation',
    name: c.name,
    url: courtUrl(c.slug),
    description: courtDescription(c),
    geo: { '@type': 'GeoCoordinates', latitude: c.coordinates.lat, longitude: c.coordinates.lng },
    hasMap: c.mapsUrl,
    image: c.images.map((i) => abs(i.src)),
  }
  if (c.address)
    ld.address = {
      '@type': 'PostalAddress',
      streetAddress: c.address,
      addressLocality: c.city,
      ...(c.province ? { addressRegion: c.province } : {}),
      addressCountry: 'PH',
    }
  if (c.phone) ld.telephone = c.phone
  if (safeUrl(c.website)) ld.sameAs = [c.website]
  if (c.rating != null && c.reviews != null && c.reviews > 0)
    ld.aggregateRating = { '@type': 'AggregateRating', ratingValue: c.rating, reviewCount: c.reviews, bestRating: 5 }
  if (c.hours) {
    const spec = Object.entries(c.hours)
      .map(([day, h]) => ({ day, r: parseRange(h) }))
      .filter((x) => x.r)
      .map(({ day, r }) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: day, ...r }))
    if (spec.length) ld.openingHoursSpecification = spec
  }
  return ld
}

function faqJsonLd(c: Court): object | null {
  const faq = courtFaq(c)
  if (!faq.length) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  }
}

export function courtBodyHtml(c: Court, all: CourtIndexItem[] = [], citySlugs: Set<string> = new Set()): string {
  const facts = [
    c.address && `<p>Address: ${esc(c.address)}</p>`,
    c.phone && `<p>Phone: ${esc(c.phone)}</p>`,
    safeUrl(c.website) && `<p>Website: <a href="${esc(c.website!)}" rel="nofollow">${esc(c.website!)}</a></p>`,
    c.rating != null && `<p>Rating: ${c.rating.toFixed(1)} / 5${c.reviews != null ? ` (${c.reviews} reviews)` : ''}</p>`,
    hoursSummary(c.hours) && `<p>Hours: ${esc(hoursSummary(c.hours)!)}</p>`,
  ]
    .filter(Boolean)
    .join('')
  const imgs = c.images.map((i, n) => `<img src="${esc(i.src)}" alt="${esc(`${c.name} photo ${n + 1}`)}">`).join('')
  const faq = courtFaq(c)
    .map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`)
    .join('')
  // Mirrors the visible "Around <court>" section (courts within 5 km).
  const around = courtsWithin(c, all, 5)
    .slice(0, 8)
    .map(({ court: x, km }) => `<li><a href="/courts/${esc(x.slug)}">${esc(x.name)}</a> — ${distanceLabel(km)}</li>`)
    .join('')
  return (
    `<main><nav><a href="/courts">Courts</a> › ${cityLink(c, citySlugs)}</nav><h1>${esc(c.name)}</h1>` +
    `<p>${esc(courtDescription(c))}</p>${facts}${imgs}` +
    (around ? `<h2>Around ${esc(c.name)}</h2><ul>${around}</ul>` : '') +
    (faq ? `<h2>FAQ</h2>${faq}` : '') +
    `</main>`
  )
}

export function listJsonLd(items: CourtIndexItem[]): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Pickleball Courts in the Philippines',
    itemListElement: items.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: courtUrl(x.slug), name: x.name })),
  }
}

export function listBodyHtml(items: CourtIndexItem[], cities: City[] = []): string {
  const li = items
    .map((x) => `<li><a href="/courts/${esc(x.slug)}">${esc(x.name)}</a> — ${esc(x.city)}</li>`)
    .join('')
  const byCity = cities.length ? `<section><h2>Browse by city</h2><ul>${cities.map((c) => `<li><a href="${cityPath(c.slug)}">Pickleball courts in ${esc(c.name)}</a> (${c.courts.length})</li>`).join('')}</ul></section>` : ''
  return `<main><h1>Pickleball Courts in the Philippines</h1>${byCity}<ul>${li}</ul></main>`
}

export function sitemapXml(slugs: string[], fireLabSlugs: string[] = [], citySlugs: string[] = []): string {
  const urls = [`${SITE_URL}/`, `${SITE_URL}/courts`, `${SITE_URL}/paddles`, `${SITE_URL}/firelab`, ...fireLabSlugs.map(fireLabUrl), `${SITE_URL}/privacy`, `${SITE_URL}/terms`, ...citySlugs.map(cityUrl), ...slugs.map(courtUrl)]
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n') +
    `\n</urlset>\n`
  )
}

/** public/llms.txt plus a link to every published court, inserted before the "Optional" section. */
export function llmsTxt(base: string, items: CourtIndexItem[], cities: City[] = []): string {
  if (!items.length) return base
  const byCity = cities.length ? `## Courts by city\n\n${cities.map((c) => `- [Pickleball courts in ${c.name}](${cityUrl(c.slug)}): ${c.courts.length} courts, ${c.province}`).join('\n')}\n\n` : ''
  const courts = `${byCity}## Courts\n\n${items.map((c) => `- [${c.name.replace(/[[\]]/g, '\\$&')}](${courtUrl(c.slug)}): ${c.city}`).join('\n')}\n\n`
  const i = base.indexOf('## Optional')
  return i < 0 ? `${base.trimEnd()}\n\n${courts}` : base.slice(0, i) + courts + base.slice(i)
}

export type ImageInfo = { width: number; height: number; type: string }
/** Share/search preview image: a site path or absolute URL. */
export type HeadInput = { title: string; description: string; canonical: string; image?: string | null; imageAlt?: string; jsonLd: object[]; article?: { published: string; modified: string; section: string } }

/**
 * Looks up an image's real size at build time (see vite-plugin-generate-court-pages.ts, which reads the file header).
 * Defaults to "unknown", so pages still render (without size tags) in tests and other callers.
 */
let lookupImage: (src: string) => ImageInfo | null = () => null
export function setImageInfo(fn: (src: string) => ImageInfo | null): void {
  lookupImage = fn
}

/** Share images (1200×630, the 1.91:1 size Facebook, X, LinkedIn and Google Discover recommend). */
export const HOME_IMAGE = '/images/banner.png'
export const PADDLES_IMAGE = '/images/paddles-banner.png'
export const COURTS_IMAGE = '/images/courts-banner.png'

function imageTags(src: string | null | undefined, alt: string): string[] {
  if (!src) return []
  const url = esc(abs(src))
  const info = lookupImage(src)
  return [
    `<meta property="og:image" content="${url}">`,
    `<meta property="og:image:secure_url" content="${url}">`,
    ...(info
      ? [
          `<meta property="og:image:type" content="${info.type}">`,
          `<meta property="og:image:width" content="${info.width}">`,
          `<meta property="og:image:height" content="${info.height}">`,
        ]
      : []),
    `<meta property="og:image:alt" content="${esc(alt)}">`,
    `<meta name="twitter:image" content="${url}">`,
    `<meta name="twitter:image:alt" content="${esc(alt)}">`,
  ]
}

/** schema.org ImageObject with the build-time size when known. */
function imageObject(src: string, caption: string): object {
  const info = lookupImage(src)
  return { '@type': 'ImageObject', url: abs(src), caption, ...(info ? { width: info.width, height: info.height } : {}) }
}

export function renderPage(template: string, head: HeadInput, body: string): string {
  const tags = [
    `<meta name="description" content="${esc(head.description)}">`,
    `<link rel="canonical" href="${esc(head.canonical)}">`,
    `<meta property="og:type" content="${head.article ? 'article' : 'website'}">`,
    ...(head.article ? [
      `<meta property="article:published_time" content="${esc(head.article.published)}">`,
      `<meta property="article:modified_time" content="${esc(head.article.modified)}">`,
      `<meta property="article:section" content="${esc(head.article.section)}">`,
    ] : []),
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${esc(head.title)}">`,
    `<meta property="og:description" content="${esc(head.description)}">`,
    `<meta property="og:url" content="${esc(head.canonical)}">`,
    `<meta property="og:locale" content="en_PH">`,
    // Alt text defaults to the page title; court pages pass the court name.
    ...imageTags(head.image, head.imageAlt ?? head.title),
    `<meta name="twitter:card" content="${head.image ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${esc(head.title)}">`,
    `<meta name="twitter:description" content="${esc(head.description)}">`,
    // Lets Google show a large image preview in Search and Discover.
    `<meta name="robots" content="index, follow, max-image-preview:large">`,
    ...head.jsonLd.map(jsonLdScript),
  ]
    .filter(Boolean)
    .join('\n    ')
  return template
    // Function replacements: scraped text may contain $' or $& which string replacements expand.
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(head.title)}</title>`)
    .replace(/<meta name="description"[^>]*>\s*/, () => '')
    .replace('</head>', () => `    ${tags}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
}

export function courtPage(template: string, c: Court, all: CourtIndexItem[] = [], citySlugs: Set<string> = new Set()): string {
  const ld = [courtJsonLd(c), faqJsonLd(c), courtBreadcrumbJsonLd(c, citySlugs)].filter((x): x is object => x !== null)
  return renderPage(
    template,
    { title: courtTitle(c), description: courtDescription(c), canonical: courtUrl(c.slug), image: c.thumbnail ?? '/icon-512.png', imageAlt: c.name, jsonLd: ld },
    courtBodyHtml(c, all, citySlugs),
  )
}

export const HOME_DESCRIPTION =
  'Find pickleball courts across the Philippines. Browse photos, opening hours, phone numbers, and directions for courts near you.'

export function homePage(template: string, items: CourtIndexItem[], paddles: Paddle[] = []): string {
  const featuredPaddles = selectFeaturedPaddles(paddles)
  const paddleList = featuredPaddles.map(paddle => {
    const price = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(paddle.pricePhp)
    const image = paddleImageSrc(paddle)
    return `<li><h3>${esc(paddle.model)}</h3>${image ? `<img src="${esc(image)}" alt="${esc(paddle.model)}" width="260" height="210">` : ''}<p>${esc(paddle.brand)} · ${esc(price)} PHP estimate</p><a href="/paddles?${esc(new URLSearchParams({ brand: paddle.brand.trim() }).toString())}">Explore ${esc(paddle.brand)}</a></li>`
  }).join('')
  const body =
    `<main><h1>Find a Pickleball Court in the Philippines</h1><p>${esc(HOME_DESCRIPTION)}</p>` +
    `<p><a href="/courts">Browse all ${items.length} pickleball courts</a></p>` +
    `<p><a href="/firelab">FireLab: learn how to play, score and pick gear</a></p>` +
    (featuredPaddles.length ? `<section><h2>Popular Paddles</h2><ul>${paddleList}</ul></section>` : '') +
    `</main>`
  return renderPage(
    template,
    {
      title: `Pickleball Courts in the Philippines | ${SITE_NAME}`,
      description: HOME_DESCRIPTION,
      canonical: `${SITE_URL}/`,
      image: HOME_IMAGE,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: SITE_NAME,
          url: `${SITE_URL}/`,
          description: HOME_DESCRIPTION,
          inLanguage: 'en-PH',
          image: imageObject(HOME_IMAGE, `Pickleball Courts in the Philippines | ${SITE_NAME}`),
          potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/search?q={search_term_string}` }, 'query-input': 'required name=search_term_string' },
        },
        { '@context': 'https://schema.org', '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/`, logo: `${SITE_URL}/icon-512.png` },
      ],
    },
    body,
  )
}

export const PADDLES_TITLE = `Pickleball Paddles: Compare Prices & Specs | ${SITE_NAME}`
export const paddlesDescription = (n: number) =>
  `Compare ${n} pickleball paddles sold in the Philippines by brand, core thickness, shape, weight and feel, with estimated prices in PHP.`

export function paddlesPage(template: string, paddles: Paddle[]): string {
  const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 })
  const sorted = [...paddles].sort((a, b) => a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model))
  const counts = facetCounts(indexPaddles(paddles), '', {})
  const facets = FACETS.map(({ key, label }) => `<li>${esc(label)}: ${counts[key].map((v) => esc(v.value)).join(', ')}</li>`).join('')
  const items = sorted.map((paddle) => {
    const image = paddleImageSrc(paddle)
    const source = paddleSourceUrl(paddle.sourceUrl)
    return `<li><h2>${esc(paddle.model)}</h2>` +
      (image ? `<img src="${esc(image)}" alt="${esc(`${paddle.brand} ${paddle.model}`)}" width="260" height="210" loading="lazy">` : '') +
      `<p>${esc(paddle.brand)} · ${esc(peso.format(paddle.pricePhp))} estimated</p>` +
      (paddle.specs ? `<p>${esc(paddle.specs)}</p>` : '') +
      (source ? `<a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Explore ${esc(paddle.brand)}</a>` : '') +
      `</li>`
  }).join('')
  const body =
    `<main><nav aria-label="Breadcrumb"><a href="/">Home</a> / Paddles</nav><h1>Pickleball Paddles</h1><p>${esc(paddlesDescription(paddles.length))}</p>` +
    `<section><h2>Filter by</h2><ul>${facets}</ul></section><ul>${items}</ul></main>`
  const url = `${SITE_URL}/paddles`
  return renderPage(
    template,
    {
      title: PADDLES_TITLE,
      description: paddlesDescription(paddles.length),
      canonical: url,
      image: PADDLES_IMAGE,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Pickleball Paddles',
          url,
          description: paddlesDescription(paddles.length),
          inLanguage: 'en-PH',
          image: imageObject(PADDLES_IMAGE, PADDLES_TITLE),
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: sorted.length,
            itemListElement: sorted.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: `${p.brand} ${p.model}`, ...(paddleImageSrc(p) ? { image: abs(paddleImageSrc(p)!) } : {}) })),
          },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: 'Paddles', item: url },
          ],
        },
      ],
    },
    body,
  )
}

export function listPage(template: string, items: CourtIndexItem[], cities: City[] = []): string {
  return renderPage(
    template,
    {
      title: LIST_TITLE,
      description: `Find ${items.length} pickleball courts in the Philippines with photos, opening hours, phone numbers, and directions.`,
      canonical: `${SITE_URL}/courts`,
      image: COURTS_IMAGE,
      jsonLd: [listJsonLd(items)],
    },
    listBodyHtml(items, cities),
  )
}

/** Use the same source policy content for direct visits and the React app. */
export function legalPage(template: string, page: LegalPageId): string {
  const policy = LEGAL_PAGES[page]
  const nodeHtml = (node: LegalNode): string => typeof node === 'string' ? esc(node) : `<${node.tag}>${node.children.map(nodeHtml).join('')}</${node.tag}>`
  const body = `<main><nav aria-label="Breadcrumb"><a href="/">Home</a> / ${esc(policy.title)}</nav><h1>${esc(policy.title)}</h1><p>${esc(policy.description)}</p><p>Last updated: <time datetime="${policy.updatedDate}">${esc(policy.updated)}</time></p>` +
    policy.sections.map(section => `<section id="${esc(section.id)}"><h2>${esc(section.title)}</h2>${section.content.map(nodeHtml).join('')}</section>`).join('') +
    `<nav aria-label="Policies"><a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms and Conditions</a></nav></main>`
  return renderPage(template, { title: `${policy.title} | ${SITE_NAME}`, description: policy.description, canonical: `${SITE_URL}/${page}`, image: '/icon-512.png', jsonLd: [] }, body)
}

const nodeText = (node: LegalNode): string => typeof node === 'string' ? node : node.children.map(nodeText).join(' ')
const articleWords = (a: FireLabArticle) => a.sections.flatMap(s => [s.title, ...s.content.map(nodeText)]).join(' ').split(/\s+/).filter(Boolean).length

const nodeHtml = (node: LegalNode): string => typeof node === 'string' ? esc(node) : `<${node.tag}>${node.children.map(nodeHtml).join('')}</${node.tag}>`

export function fireLabListPage(template: string, articles: FireLabArticle[]): string {
  const items = articles.map(a => `<li><h2><a href="/firelab/${esc(a.slug)}">${esc(a.title)}</a></h2><p>${esc(a.category)} · ${a.readMinutes} min read</p><p>${esc(a.description)}</p></li>`).join('')
  const body = `<main><nav aria-label="Breadcrumb"><a href="/">Home</a> / FireLab</nav><h1>FireLab</h1><p>${esc(FIRELAB_DESCRIPTION)}</p><ul>${items}</ul></main>`
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: FIRELAB_TITLE, description: FIRELAB_DESCRIPTION, url: `${SITE_URL}/firelab`,
    mainEntity: { '@type': 'ItemList', itemListElement: articles.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: fireLabUrl(a.slug), name: a.title })) },
  }
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
    { '@type': 'ListItem', position: 2, name: 'FireLab', item: `${SITE_URL}/firelab` },
  ] }
  return renderPage(template, { title: `${FIRELAB_TITLE} | ${SITE_NAME}`, description: FIRELAB_DESCRIPTION, canonical: `${SITE_URL}/firelab`, image: HOME_IMAGE, jsonLd: [jsonLd, crumbs] }, body)
}

export function fireLabArticlePage(template: string, article: FireLabArticle, articles: FireLabArticle[]): string {
  const url = fireLabUrl(article.slug)
  const body = `<main><nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/firelab">FireLab</a> / ${esc(article.title)}</nav><h1>${esc(article.title)}</h1><p>${esc(article.description)}</p>` +
    `<p>${article.readMinutes} min read · Updated <time datetime="${article.updatedDate}">${esc(article.updated)}</time></p>` +
    article.sections.map(section => `<section id="${esc(section.id)}"><h2>${esc(section.title)}</h2>${section.content.map(nodeHtml).join('')}</section>`).join('') +
    `<nav aria-label="More FireLab guides"><ul>${articles.filter(a => a.slug !== article.slug).map(a => `<li><a href="/firelab/${esc(a.slug)}">${esc(a.title)}</a></li>`).join('')}</ul></nav></main>`
  const jsonLd = [
    { '@context': 'https://schema.org', '@type': 'Article', headline: article.title, description: article.description, articleSection: article.category, inLanguage: 'en-PH',
      datePublished: article.publishedDate, dateModified: article.updatedDate, mainEntityOfPage: url, image: imageObject(HOME_IMAGE, article.title),
      timeRequired: `PT${article.readMinutes}M`, wordCount: articleWords(article),
      author: { '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/` },
      publisher: { '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/`, logo: { '@type': 'ImageObject', url: `${SITE_URL}/icon-512.png` } } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'FireLab', item: `${SITE_URL}/firelab` },
      { '@type': 'ListItem', position: 3, name: article.title, item: url },
    ] },
  ]
  return renderPage(template, { title: fireLabTitle(article), description: article.description, canonical: url, image: HOME_IMAGE, imageAlt: article.title, jsonLd,
    article: { published: article.publishedDate, modified: article.updatedDate, section: article.category } }, body)
}

function cityLink(c: Pick<Court, 'city' | 'province' | 'address'>, citySlugs: Set<string>): string {
  const name = courtLocality(c)
  const slug = citySlug(name)
  return citySlugs.has(slug) ? `<a href="${cityPath(slug)}">${esc(name)}</a>` : esc(c.city)
}

function courtBreadcrumbJsonLd(c: Court, citySlugs: Set<string>): object {
  const name = courtLocality(c)
  const slug = citySlug(name)
  const items = [
    { name: 'Courts', item: `${SITE_URL}/courts` },
    ...(citySlugs.has(slug) ? [{ name, item: cityUrl(slug) }] : []),
    { name: c.name, item: courtUrl(c.slug) },
  ]
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((x, i) => ({ '@type': 'ListItem', position: i + 1, ...x })) }
}

export const cityTitle = (city: City) => `Pickleball Courts in ${city.name} (${city.courts.length}) | ${SITE_NAME}`

export function cityDescription(city: City): string {
  const f = cityFacts(city)
  return fitDescription([
    `${f.count} pickleball courts in ${city.name}${city.province && city.province !== city.name ? `, ${city.province}` : ''} with opening hours, ratings, photos and directions.`,
    f.late.length ? `${f.late.length} open until 10 PM or later.` : '',
    f.rated[0] ? `Top rated: ${f.rated[0].name}.` : '',
  ].filter(Boolean))
}

/** /courts/city/<slug>: every court in a city, plus open-late, 24-hour and top-rated lists and an FAQ. */
export function cityBodyHtml(city: City, all: City[]): string {
  const f = cityFacts(city)
  const row = (c: CourtIndexItem) => {
    const facts = [c.rating != null ? `${c.rating.toFixed(1)}★${c.reviews != null ? ` (${c.reviews} reviews)` : ''}` : '', hoursLine(c.hours) ?? '', c.address ?? ''].filter(Boolean)
    return `<li><a href="/courts/${esc(c.slug)}">${esc(c.name)}</a>${facts.length ? ` — ${esc(facts.join(' · '))}` : ''}</li>`
  }
  const names = (list: CourtIndexItem[]) => list.slice(0, 10).map((c) => `<li><a href="/courts/${esc(c.slug)}">${esc(c.name)}</a>${hoursLine(c.hours) ? ` — ${esc(hoursLine(c.hours)!)}` : ''}</li>`).join('')
  const faq = cityFaq(city, f).map((x) => `<h3>${esc(x.q)}</h3><p>${esc(x.a)}</p>`).join('')
  const related = relatedCities(city, all).map((c) => `<li><a href="${cityPath(c.slug)}">${esc(c.name)}</a> (${c.courts.length})</li>`).join('')
  return (
    `<main><nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/courts">Courts</a> / ${esc(city.name)}</nav>` +
    `<h1>Pickleball Courts in ${esc(city.name)}</h1><p>${esc(cityDescription(city))}</p>` +
    `<section><h2>All ${f.count} courts in ${esc(city.name)}</h2><ul>${city.courts.map(row).join('')}</ul></section>` +
    (f.rated.length ? `<section><h2>Highest rated courts in ${esc(city.name)}</h2><ol>${names(f.rated.slice(0, 5))}</ol></section>` : '') +
    (f.late.length ? `<section><h2>Courts open late in ${esc(city.name)}</h2><ul>${names(f.late)}</ul></section>` : '') +
    (f.allDay.length ? `<section><h2>24-hour courts in ${esc(city.name)}</h2><ul>${names(f.allDay)}</ul></section>` : '') +
    `<section><h2>FAQ</h2>${faq}</section>` +
    (related ? `<section><h2>Pickleball courts near ${esc(city.name)}</h2><ul>${related}</ul></section>` : '') +
    `<p><a href="/paddles">Compare pickleball paddles</a> · <a href="/firelab">Learn to play</a></p></main>`
  )
}

export function cityPage(template: string, city: City, all: City[]): string {
  const url = cityUrl(city.slug)
  const f = cityFacts(city)
  return renderPage(
    template,
    {
      title: cityTitle(city),
      description: cityDescription(city),
      canonical: url,
      image: city.courts.find((c) => c.thumbnail)?.thumbnail ?? COURTS_IMAGE,
      imageAlt: `Pickleball courts in ${city.name}`,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: `Pickleball Courts in ${city.name}`,
          url,
          description: cityDescription(city),
          inLanguage: 'en-PH',
          about: { '@type': 'City', name: city.name, containedInPlace: { '@type': 'AdministrativeArea', name: city.province }, address: { '@type': 'PostalAddress', addressLocality: city.name, addressRegion: city.province, addressCountry: 'PH' } },
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: f.count,
            itemListElement: city.courts.map((c, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              item: {
                '@type': 'SportsActivityLocation',
                name: c.name,
                url: courtUrl(c.slug),
                ...(c.address ? { address: { '@type': 'PostalAddress', streetAddress: c.address, addressLocality: city.name, addressRegion: city.province, addressCountry: 'PH' } } : {}),
                geo: { '@type': 'GeoCoordinates', latitude: c.coordinates.lat, longitude: c.coordinates.lng },
                ...(c.rating != null && c.reviews ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: c.rating, reviewCount: c.reviews, bestRating: 5 } } : {}),
              },
            })),
          },
        },
        { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: cityFaq(city, f).map((x) => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })) },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: 'Courts', item: `${SITE_URL}/courts` },
            { '@type': 'ListItem', position: 3, name: city.name, item: url },
          ],
        },
      ],
    },
    cityBodyHtml(city, all),
  )
}
