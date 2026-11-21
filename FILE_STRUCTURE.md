# File Structure — Hotel Booking Page

How the hotel booking page (`/hotel/:slug`) is built, how its data and photos flow, and how to
debug it, scrape Google Maps, and manage images.

## 1. Data flow at a glance

```
Google Maps ──(scripts/gmap.js)──▶ public/hotels/<slug>/{meta.json, N.webp}, public/hotels/index.json
                                          │
                 /debug/images (edit) ◀───┤
                                          ▼
                  scripts/r2-hotels.js upload ──▶ R2 bucket "renify-site-assets" (hotels/<slug>/…)
                                                          │
Browser ── GET /hotel/<slug> ──▶ worker.js ──▶ dist/hotel/<slug>.html (built) or SPA shell
        ── GET /hotels/<slug>/meta.json, N.webp ──▶ worker.js serveR2 ──▶ R2
        ── GET /trip.json ──▶ R2 (slug → Trip.com hotel id)
        ── click "Book" ──▶ /go/hotel/<id> ──▶ worker.js 302 ──▶ trip.com (affiliate params)
```

`public/hotels/` and `public/tourists/` are git-ignored. They are the local working copy; R2 is the
live copy. Production only shows hotels whose `meta.json` has `r2.complete: true`.

## 2. Files

### Page and components

| File | Role |
|---|---|
| `src/App.jsx` | Routes. `/hotel/:slug` → `HotelDetail`. `/debug/*` routes load only in dev (`import.meta.env.DEV`). |
| `src/pages/HotelDetail.jsx` | The booking page: breadcrumb, title and rating, `Gallery`, amenities, sidebar card (price, address, phone, website, plus code), action bar (Locate / Book / Call), Google Maps iframe, `HotelFaq`, `PopularProducts`, `RecentVisits`, `NearbyHotels`. |
| `src/components/LocateModal.jsx` | Leaflet map plus OSRM driving route. It loads lazily when "Locate" is clicked. |
| `src/components/HotelList.jsx` | `HotelCard` and `Stars`, used by "More hotels in …". |
| `src/components/PopularProducts.jsx` | Klook products for the hotel's area. |
| `src/components/BookingAffiliate.jsx` | Booking.com affiliate widget (aid `2227825`). Not used by `HotelDetail`. |

### Data and helpers

| File | Role |
|---|---|
| `src/data/hotels.js` | `useHotel(slug)` fetches `/hotels/<slug>/meta.json`. `useHotels()` fetches `/hotels/index.json`. `useTripIds()` fetches `/trip.json`. Also holds the booking-link logic (see below). |
| `src/data/hotelFaq.js` | FAQ and meta description. The same text is used by the client and by the build. |
| `src/data/seoTitles.js` | `hotelTitle()` and `titleCase()`. |
| `src/data/tourists.js` | Attractions, used by the FAQ for "nearest tourist spot". |
| `src/utils/image.js` | `optimizeImage()` (Klook Cloudinary resize) and `imgCrossOrigin()`. |

### "Book" button logic (`src/data/hotels.js`)

`bookHotelUrl(hotel, ids)` tries each of these in order:

1. `tripHotelUrl`: if `trip.json[slug]` has a numeric id, the link is `/go/hotel/<id>?province=…&curr=…&sub=hotel-<slug>`.
2. `tripProvinceUrl`: if the place or address matches `TRIP_PROVINCES`, the link is `/go/province/<id>?…`.
3. `klookHotelUrl`: Klook area search (`KLOOK_AREAS`), or the Klook hotels home page if no area matches.

The currency comes from the browser locale (`browserCurrency()`), and falls back to `PHP`.

### Build and serving

| File | Role |
|---|---|
| `vite-plugin-generate-hotel-pages.js` | At build time, writes `dist/hotel/<slug>.html` from `public/hotels/*/meta.json`: SEO meta, JSON-LD, and a crawler body. |
| `seo-body.js`, `seo-common.js` | Shared SEO HTML, JSON-LD, and og:image helpers. |
| `vite.config.js` | Runs the plugins. The `exclude-public-hotels` step removes `dist/hotels`, `dist/tourists` and the R2 JSON files, unless `KEEP_HOTELS=1` is set. In dev, it proxies `/go` and `/api` to `:8100`. |
| `worker.js` | Cloudflare Worker. `/go/hotel/:id`, `/go/province/:id` and `/go/:key` redirect to Trip.com with affiliate params. `/hotels/*`, `/tourists/*`, `/trip.json`, `/misspell.json` and `/og-image-sizes.json` are served from R2. `/hotel/*` serves the SPA shell, or a 301 for deleted items (`redirects.json`), or a 404 with noindex for unknown slugs. |
| `wrangler.toml` | `STATIC` = `./dist` assets binding. `ASSETS` = R2 bucket `renify-site-assets`. |
| `vite-plugin-dev-assign.js` | Dev-only `/__debug/*` API for the debug pages (scrape, delete, update, upload, images, trip, seo, static). |

### Hotel data on disk

```
public/hotels/
├── index.json                 # all hotels (cards, search, nearby)
└── <slug>/
    ├── meta.json              # full record (see shape below)
    └── 1.webp 2.webp …        # photos; the first one is the cover/thumbnail
public/trip.json               # { "<slug>": "<tripHotelId>" }, served from R2 in production
scripts/deleted.json           # blocklist: deleted items are never re-scraped
scripts/r2-uploads.json        # last index.json / JSON upload timestamps
.webp-backup/                  # originals moved aside by the WebP converter
```

The `meta.json` shape (abridged):

```json
{
  "slug": "…", "name": "…", "rating": 4.3, "reviews": 390, "hotelClass": "2-star hotel",
  "price": "₱1,776", "address": "…", "phone": "…", "website": null, "plusCode": "…",
  "place": "Bacolod, Philippines", "coordinates": { "lat": 10.67, "lng": 122.95 },
  "mapsUrl": "https://www.google.com/maps/place/…", "thumbnail": "/hotels/<slug>/1.webp",
  "images": [{ "file": "1.webp", "src": "/hotels/<slug>/1.webp", "source": "https://lh3.googleusercontent.com/…" }],
  "r2": { "complete": true, "files": { "1.webp": { "key": "hotels/<slug>/1.webp", "bytes": 106254 } } }
}
```

## 3. Debugging the booking page

### Run locally

```bash
bun install
bun run dev            # pulls guide data from R2, then runs Vite at http://localhost:5173
bun run worker:dev     # optional: needed for the /go/* Book redirects (wrangler on :8100, proxied by Vite)
```

- Open `http://localhost:5173/hotel/<slug>`. In dev, every hotel in `public/hotels` shows, including ones not yet uploaded to R2.
- To reproduce the production view, run `bun run worker:dev` and open `http://localhost:8100/hotel/<slug>`. This uses the built `dist/` (`KEEP_HOTELS=1`) and the worker routes.

### Common problems

| Symptom | Check |
|---|---|
| "Hotel Not Found" in production but fine in dev | `meta.json` has `r2.complete` missing or `false`. Run `bun run r2:hotels status`, then `bun run r2:hotels upload <slug>`. |
| Shows in production but returns a 404 status | It was published to R2 after the last deploy, so `dist/hotel/<slug>.html` doesn't exist yet. Run `bun run deploy`. |
| Redirects to a destination page | The slug is in `scripts/deleted.json`, which maps into `dist/redirects.json`. Check with `bun run delete:item --list`. |
| Book goes to Klook instead of Trip.com | The slug is not in `public/trip.json`. Fix it in `/debug/trip-affiliate`, then upload. |
| Book link 404s in dev | `bun run worker:dev` is not running. Vite proxies `/go` to `:8100`. |
| Wrong currency on the Book link | `navigator.language` region isn't in `REGION_CURRENCY` (`src/data/hotels.js`). |
| Broken or missing photo | Open `/hotels/<slug>/<n>.webp` directly. Compare `meta.images` against the folder and against `r2.files`. Fix it in `/debug/images`. |
| Locate map is blank or has no route | Check the browser console. Leaflet needs `coordinates`, and the route depends on the public OSRM server, which is fair-use and can be down. |
| Wrong SEO title or description | `src/data/seoTitles.js` and `src/data/hotelFaq.js`. Audit them at `/debug/seo`. |

Quick checks:

```bash
curl -sI https://renify.site/hotel/<slug>                    # status + X-Robots-Tag
curl -s  https://renify.site/hotels/<slug>/meta.json | head  # R2 copy
curl -sI "https://renify.site/go/hotel/<id>"                 # 302 Location = trip.com URL
```

### Debug pages (dev only, `bun run dev`)

| Path | Use |
|---|---|
| `/debug/locations` | Assign hotels and attractions to destinations, edit phone/website/rating/price, view pending uploads. |
| `/debug/gmap` | Google Maps scraper UI (see section 4). |
| `/debug/images` | Photo manager (see section 5). |
| `/debug/seo` | SEO audit of the built HTML in `dist/`. Run `bun run build` first. |
| `/debug/misspell` | Search misspellings (`misspell.json` → R2). |
| `/debug/trip-affiliate` | Map hotel slugs to Trip.com ids (`trip.json` → R2). |
| `/debug/static` | Guide static data (R2 `static/guide-*.json`). |

Debug pages are tree-shaken out of production builds. Their API lives under `/__debug/*` in `vite-plugin-dev-assign.js` and `scripts/lib/dev-*.js`.

## 4. Google Maps scraping (gmap)

Uses Playwright (Chromium) and sharp. The output goes to `public/hotels/` or `public/tourists/`.

### CLI

```bash
# Hotels
bun run scrape:hotels "Boracay, Philippines" --max 15 --images 8
bun run scrape:hotels "Bacolod, Philippines" --in "Talisay, Negros Occidental" --max 10   # nearby town, filed under Bacolod
#   flags: --max N (default 20) --images N (default 6) --query hotels --headful (show browser)

# Tourist attractions
bun run scrape:tourists "Siquijor Island, Siquijor, Philippines" --max 30 --images 8
bun run scrape:tourists "Bacolod" --name "Campuestohan Highland Resort Shark Wave"         # one specific place
bun run scrape:tourists "Bacolod" --in "Talisay, Negros Occidental" --max 15
bun run scrape:tourists --reindex                                                       # rebuild index.json
#   flags: --keep-lodging (keep resorts/hotels Maps mixes in)
```

- Re-runs merge into the existing `index.json`. Slugs that already exist are skipped.
- Anything in `scripts/deleted.json` (matched by slug or Google place id) is never scraped again.
- Use `--headful` when Maps changes layout or a selector stops matching, so you can watch what the browser does.

### UI

1. Run `bun run dev` and open `/debug/gmap`.
2. Pick Hotels or Attractions, a destination (which fills "Location search"), "Max items" and "Max images each", then click "Scrape".
3. The log streams live. "Stop" kills the job. New items are listed with a "Delete" action.
4. Photos then have to go to R2. The page reminds you: "Upload photos to R2 before deploying".

### Removing a scraped item

```bash
bun run delete:item <slug> [--type hotel|attraction] [--dry-run] [--local-only] [--yes]
bun run delete:item --place "Bacolod" --type hotel      # everything scraped under a place
bun run delete:item --list
bun run delete:item --restore <slug>                    # allow re-scraping
```

This deletes the R2 objects and the local folder, removes the item from `index.json`, re-uploads the index, and adds the slug to `deleted.json`.

## 5. Managing images

### Rules

- Photos are WebP, at most about 200 KB each on R2, and stored under the same key as their public path (`hotels/<slug>/<n>.webp`).
- R2 serves photos with a 1-year immutable cache, so a file name is never reused. Replaced or added photos get a new name.
- The first image in `meta.images` is the cover and the `thumbnail`.
- Any local change sets `r2.complete = false`. In production the hotel stays at its last published state until it is uploaded again.

### UI: `/debug/images`

1. Browse the tree: Region → Destination → Hotels/Attractions → item. You can also search.
2. In the editor you can:
   - "Add photos", or drop image files onto the editor
   - "Replace" one photo (it keeps its position)
   - "Delete" a photo
   - reorder with ← and →, or click "Cover" to move a photo first
3. "Upload to R2" pushes one item. It deletes the removed or replaced R2 objects (`meta.r2.removed`), then runs `scripts/r2-hotels.js upload <slug>`.
4. "Batch upload to R2" pushes every pending item.
5. "Convert" or "Convert all to WebP" converts photos locally. Upload them afterwards.

### CLI

```bash
bun run r2:hotels status
bun run r2:hotels upload [slug ...] [--dry-run] [--concurrency 4]
bun run r2:hotels clear <slug ...> | --all        # reset upload state so it uploads again
bun run r2:tourists status|upload|clear …         # same, for public/tourists

bun run webp status
bun run webp convert [slug ...] [--kind hotel|attraction] [--dry-run] [--no-backup] [--delete-old]

bun run r2:json [trip|misspell|og-image-sizes]    # JSON data files → R2
bun run og:sizes                                  # re-measure remote og:images after changing one
```

### Publish checklist

```bash
bun run r2:hotels upload && bun run r2:tourists upload   # or "Batch upload to R2" on /debug/images
bun run r2:json trip                                      # if trip.json changed
bun run deploy                                            # rebuild dist/hotel/<slug>.html + deploy the worker
```

## 6. SEO guide

The site is a client-rendered SPA. For SEO, the build writes a static HTML page for every published URL, with full `<head>` tags, JSON-LD, and a hidden crawler body. React replaces that body when the app mounts.

### How a hotel page gets its SEO

| Layer | Where | What |
|---|---|---|
| Built HTML (crawlers, first paint) | `vite-plugin-generate-hotel-pages.js` → `dist/hotel/<slug>.html` | Title, description, canonical, og:image (with `og:image:width/height/type` from the R2 photo size), a preload of the cover photo and `meta.json`, JSON-LD (`Hotel` + `FAQPage` + `BreadcrumbList` + `Organization`), and a hidden body (`seo-body.js`) with the FAQ and nearby hotels and attractions. |
| Client (after React mounts) | `src/pages/HotelDetail.jsx` `<Helmet>` | The same title, description, canonical, and og tags, built by the same helpers. |
| Unknown or deleted URL | `worker.js` `itemPage` | 301 to the destination guide (from `dist/redirects.json`), or a 404 with `X-Robots-Tag: noindex`. This avoids soft 404s. |

The built HTML and the Helmet tags must stay identical. Both read from the same files, so edit the helper and not the page:

| Helper | Output |
|---|---|
| `src/data/seoTitles.js` | Titles. Keyword first, a modifier, then `\| renify.site`. Limits are ≤ 65 chars and ≤ 600 px wide (`MAX_CHARS`, `MAX_PX`). `pickTitle()` uses the longest candidate that fits. Hotel candidates: `<Name>, <Place>: Rates, Photos & Reviews` → `…: Rates & Reviews` → `…: Rates & Photos` → `<Name>, <Place>` → `<Name>`. |
| `src/data/hotelFaq.js` | `hotelDescription()` writes the meta description from the class, price, rating and reviews, and the nearest attraction within 10 km or the street. `hotelFaq()` writes the FAQ items, which are shown on the page and also used in `FAQPage` JSON-LD. |
| `src/data/attractionFaq.js`, `faqUtils.js` | The same, for attractions. |
| `src/data/LandingPages.js` | `seoData`: title, description and ogImage for the home and landing pages. |
| `seo-common.js` | `commonHead()` (robots, hreflang `x-default`, PH geo hints), the JSON-LD node builders (`organizationNode`, `webPageNode`, `breadcrumbNode`, `jsonLdScript`), `abs()`, `esc()`, and the og:image size helpers (`r2PhotoSize`, `setOgImageMeta`). |
| `seo-body.js` | `seoBodyHtml()` / `injectSeoBody()` write the hidden `#seo-content` inside `#root`. `nearest()` and `kmText()` produce the nearby lists. |

**Crawler body rule:** the hidden body must mirror what the visible page shows (same names, text and photos). Hidden text that differs from the page can be treated as cloaking. Keep one `h1`, keep heading order h2 → h3, and give every `img` an `alt` and a `width`/`height`.

### Other build outputs

| Plugin | Output |
|---|---|
| `vite-plugin-generate-destination-pages.js` | `dist/destinations/<id>.html` |
| `vite-plugin-generate-landing-page.js` | Landing pages from `seoData` (`/destinations`, `/about`) |
| `vite-plugin-generate-attraction-pages.js` | `dist/attractions/<slug>.html`. JSON-LD is `TouristAttraction` with `OpeningHoursSpecification`. |
| `vite-plugin-generate-guide-pages.js` | Guide pages and their og images (`bun run og:guides`) |
| `vite-plugin-generate-sitemap.js` | `sitemap.xml`. It includes only published hotels and attractions (`r2.complete`) and published guides. |
| `vite-plugin-generate-robots.js` | `robots.txt` (allows all; links the sitemap and llms.txt) |
| `vite-plugin-generate-llms.js` | `llms.txt` and `llms-full.txt` for AI search |
| `vite-plugin-generate-redirects.js` | `redirects.json` (301 targets for deleted items) |
| `vite-plugin-generate-search-json.js` | `search.json` for `/search` |
| `vite.config.js` (`home-title`, `home-seo-body`, `preload-home-chunk`) | Home `<title>` and og titles, the home crawler body, and a modulepreload of the home chunk (for LCP) |

### Auditing

```bash
bun run build        # head tags only exist in dist/
bun run dev          # then open /debug/seo and pick a scope: all | landing | destination | hotel | attraction | guide
```

`scripts/lib/seo-audit.js` checks every built page and reports `error`, `warn`, or `info`:

- **error:** `title`, `desc`, `canonical`, `canonical-dup`, `noindex`, `viewport`, `img-alt`, `jsonld-invalid`, `og-image-missing`, `og-image-abs`, and the guide checks (`guide-schema`, `guide-title-long`, `guide-title-year`).
- **warn:** `title-long`/`title-short`, `desc-long`/`desc-short`, `canonical-mismatch`, `og-url`, `og-image-small`/`og-image-type`, `heading-skip`, `jsonld`/`jsonld-type`, `lang`, `body`, `guide-stale`, `guide-links`, `guide-og-size`, `guide-desc-length`.
- **info:** `thin`, `desc-typo`, `og-image-ratio`.

Spot-check production:

```bash
curl -s https://renify.site/hotel/<slug> | grep -E '<title>|name="description"|rel="canonical"|og:image'
curl -s https://renify.site/hotel/<slug> | grep -o '"@type":"[A-Za-z]*"' | sort -u
curl -s https://renify.site/sitemap.xml | grep -c '<loc>'
```

You can also run the URL through Google's Rich Results Test and the Facebook Sharing Debugger for og:image.

### Share images (og:image)

- Hotels and attractions use their cover photo from R2. Its size is measured at build time by `r2PhotoSize()`.
- Destination and landing pages use remote images. Their sizes are cached in `public/og-image-sizes.json`. Re-run `bun run og:sizes` after changing one, then `bun run r2:json og-image-sizes`.
- For Facebook, images should be at least 600×315, JPEG or PNG, and no larger than 8 MB. `og:sizes` warns when an image breaks these limits.

### Content and CTR guide

`free_travel_guide_seo_ctr_playbook.md` holds the editorial standards for guides: keyword archetypes, the on-page and SERP CTR checklist, structured data, internal links and conversion, OG and social sharing, and the pre-publish audit.

### SEO checklist when changing the hotel page

1. Change the text in `seoTitles.js` / `hotelFaq.js`, not inline in `HotelDetail.jsx`, so the built HTML and the client stay identical.
2. If you add a visible section, add the matching part to `seoBodyHtml()` in `vite-plugin-generate-hotel-pages.js`.
3. Run `bun run build`, then check `/debug/seo` with the `hotel` scope. There should be no `error`.
4. Run `bun run deploy`. New hotels get a built page, a sitemap entry, and an llms entry only after a deploy.
