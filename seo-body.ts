import { courtDescription, courtFaq, hoursSummary } from './src/data/courtFaq.ts'
import { courtsWithin, distanceLabel } from './src/data/courts.ts'
import { LIST_TITLE, SITE_NAME, SITE_URL, courtTitle } from './src/data/seo.ts'
import type { Court, CourtIndexItem } from './src/types/court.ts'
import { safeUrl } from './scripts/lib/maps.ts'
import { LEGAL_PAGES, type LegalNode, type LegalPageId } from './src/data/legal.ts'
import { paddleImageSrc, paddleSourceUrl, selectFeaturedPaddles } from './src/data/paddles.ts'
import type { Paddle } from './src/types/paddle.ts'

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const abs = (path: string) => (path.startsWith('http') ? path : SITE_URL + path)
export const courtUrl = (slug: string) => `${SITE_URL}/courts/${slug}`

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

export function courtBodyHtml(c: Court, all: CourtIndexItem[] = []): string {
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
    `<main><nav><a href="/courts">Courts</a> › ${esc(c.city)}</nav><h1>${esc(c.name)}</h1>` +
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

export function listBodyHtml(items: CourtIndexItem[]): string {
  const li = items
    .map((x) => `<li><a href="/courts/${esc(x.slug)}">${esc(x.name)}</a> — ${esc(x.city)}</li>`)
    .join('')
  return `<main><h1>Pickleball Courts in the Philippines</h1><ul>${li}</ul></main>`
}

export function sitemapXml(slugs: string[]): string {
  const urls = [`${SITE_URL}/`, `${SITE_URL}/courts`, `${SITE_URL}/paddles`, `${SITE_URL}/privacy`, `${SITE_URL}/terms`, ...slugs.map(courtUrl)]
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${esc(u)}</loc></url>`).join('\n') +
    `\n</urlset>\n`
  )
}

/** public/llms.txt plus a link to every published court, inserted before the "Optional" section. */
export function llmsTxt(base: string, items: CourtIndexItem[]): string {
  if (!items.length) return base
  const courts = `## Courts\n\n${items.map((c) => `- [${c.name.replace(/[[\]]/g, '\\$&')}](${courtUrl(c.slug)}): ${c.city}`).join('\n')}\n\n`
  const i = base.indexOf('## Optional')
  return i < 0 ? `${base.trimEnd()}\n\n${courts}` : base.slice(0, i) + courts + base.slice(i)
}

export type HeadInput = { title: string; description: string; canonical: string; image?: string | null; jsonLd: object[] }

/** Fill the built index.html shell with page-specific head tags and crawler body. */
export function renderPage(template: string, head: HeadInput, body: string): string {
  const tags = [
    `<meta name="description" content="${esc(head.description)}">`,
    `<link rel="canonical" href="${esc(head.canonical)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${esc(head.title)}">`,
    `<meta property="og:description" content="${esc(head.description)}">`,
    `<meta property="og:url" content="${esc(head.canonical)}">`,
    head.image ? `<meta property="og:image" content="${esc(abs(head.image))}">` : '',
    `<meta name="twitter:card" content="${head.image ? 'summary_large_image' : 'summary'}">`,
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

export function courtPage(template: string, c: Court, all: CourtIndexItem[] = []): string {
  const ld = [courtJsonLd(c), faqJsonLd(c)].filter((x): x is object => x !== null)
  return renderPage(
    template,
    { title: courtTitle(c), description: courtDescription(c), canonical: courtUrl(c.slug), image: c.thumbnail ?? '/icon-512.png', jsonLd: ld },
    courtBodyHtml(c, all),
  )
}

export const HOME_DESCRIPTION =
  'Find pickleball courts across the Philippines. Browse photos, opening hours, phone numbers, and directions for courts near you.'

export function homePage(template: string, items: CourtIndexItem[], paddles: Paddle[] = []): string {
  const featuredPaddles = selectFeaturedPaddles(paddles)
  const paddleList = featuredPaddles.map(paddle => {
    const source = paddleSourceUrl(paddle.sourceUrl)
    const price = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(paddle.pricePhp)
    const image = paddleImageSrc(paddle)
    return `<li><h3>${esc(paddle.model)}</h3>${image ? `<img src="${esc(image)}" alt="${esc(paddle.model)}" width="260" height="210">` : ''}<p>${esc(paddle.brand)} · ${esc(price)} PHP estimate</p>${source ? `<a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Explore ${esc(paddle.brand)}</a>` : ''}</li>`
  }).join('')
  const body =
    `<main><h1>Find a Pickleball Court in the Philippines</h1><p>${esc(HOME_DESCRIPTION)}</p>` +
    `<p><a href="/courts">Browse all ${items.length} pickleball courts</a></p>` +
    (featuredPaddles.length ? `<section><h2>Popular Paddles</h2><ul>${paddleList}</ul></section>` : '') +
    `</main>`
  return renderPage(
    template,
    {
      title: `Pickleball Courts in the Philippines | ${SITE_NAME}`,
      description: HOME_DESCRIPTION,
      canonical: `${SITE_URL}/`,
      image: '/icon-512.png',
      jsonLd: [
        { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: `${SITE_URL}/` },
        { '@context': 'https://schema.org', '@type': 'Organization', name: SITE_NAME, url: `${SITE_URL}/`, logo: `${SITE_URL}/icon-512.png` },
      ],
    },
    body,
  )
}

export function listPage(template: string, items: CourtIndexItem[]): string {
  return renderPage(
    template,
    {
      title: LIST_TITLE,
      description: `Find ${items.length} pickleball courts in the Philippines with photos, opening hours, phone numbers, and directions.`,
      canonical: `${SITE_URL}/courts`,
      image: items.find((x) => x.thumbnail)?.thumbnail ?? '/icon-512.png',
      jsonLd: [listJsonLd(items)],
    },
    listBodyHtml(items),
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
