# Pickleball Courts Directory — Design

Date: 2026-11-21
Status: draft, pending approval

## Intent

Build a directory of pickleball courts in the Philippines on `events-ph.com`, fed by scraping
Google Maps. The architecture follows the existing hotel booking pipeline (see `FILE_STRUCTURE.md`,
from a separate project, renify.site). The design is ported, not the code: that project is plain
JS, and this repo is a blank Vite + React 19 + TypeScript template with no commits.

A visitor finds a court, sees its photos, rating, hours and location, and then goes there,
calls it, or opens its website or Facebook page.

## Goals

- `https://events-ph.com/courts` lists all published courts. It has search by name and a city filter.
- `https://events-ph.com/courts/<slug>` is one court's page.
- A CLI scraper pulls courts and photos from Google Maps for a given city.
- Court data and photos live in R2. You can publish a court without redeploying the site.
- A crawler-readable prebuilt HTML page for each court: title, meta description, JSON-LD, body text.
- Phase 2: dev-only debug pages for scraping, photo management and data edits.

## Non-goals

- No affiliate links or "Book" redirects (no `/go/*`, no `trip.json`). This may be added later.
- No booking, payments, accounts, or reviews written by users.
- No court data that Google Maps doesn't provide (number of courts, indoor or outdoor, surface,
  fees). This may be edited in later.
- No events features. `/` is a simple home page that links to `/courts`. Nothing is live on the domain yet, so this Worker owns all of `events-ph.com`.
- No Klook/PopularProducts, BookingAffiliate, or misspellings feature.

## Anti-goals

- Non-pickleball places listed as courts, such as sports shops, generic gyms or basketball-only courts.
- Duplicate court pages for the same Google place.
- A court whose upload is half done showing up in production.
- Admin or debug tooling shipped in the production bundle.

## Constraints

- Stack: Vite 8, React 19 (React Compiler), TypeScript, oxlint. Use bun for everything (`bun run …`, `bunx`).
- Hosting: Cloudflare Worker with a static assets binding (`dist/`) and an R2 bucket.
- R2 serves photos with a 1-year immutable cache, so a photo file name is never reused.
- Photos are WebP, about 200 KB or smaller, with at most 6 per court by default.
- `public/courts/` is git-ignored. It's the local working copy, and R2 is the live copy.

## Approaches considered

1. **Full port in one go.** R2, Worker, prebuilt pages, CLI and all the debug pages at once.
   It gives the most capability, but nothing is usable until everything is done.
2. **Static only, no R2.** Data and photos are shipped as static assets on every deploy. That's
   about half the work, but every court needs a redeploy, and the photos can't go in git, so
   deploys only work from one machine.
3. **Full port in two phases. (Picked)** Phase 1 is the scraper CLI, R2 upload, Worker and
   public pages. Phase 2 adds the debug pages. It ends up as the same system as 1, real pages
   ship sooner, and the debug tools are built around real data.

## Design

### Data flow

```
Google Maps ──(scripts/gmap.ts)──▶ public/courts/<slug>/{meta.json, N.webp}, public/courts/index.json
                                          │
                 /debug/images (phase 2) ◀┤
                                          ▼
                 scripts/r2-courts.ts upload ──▶ R2 bucket (courts/<slug>/…, courts/index.json)
                                                          │
Browser ── GET /courts            ──▶ worker ──▶ dist/courts/index.html (prebuilt) → SPA
        ── GET /courts/<slug>     ──▶ worker ──▶ dist/courts/<slug>.html (prebuilt) or SPA shell or 404
        ── GET /courts/<slug>/meta.json, N.webp, /courts/index.json ──▶ worker serveR2 ──▶ R2
```

Path collision: `/courts/<slug>` is an HTML page, and `/courts/<slug>/…` holds data and photos.
The Worker tells them apart by trailing segments and file extension. A request with an extension
(`.json`, `.webp`) goes to R2, and anything else is a page.

### Files

| File | Role |
|---|---|
| `src/main.tsx`, `src/App.tsx` | Router (`react-router`). `/courts` → `CourtList`, `/courts/:slug` → `CourtDetail`. `/debug/*` is lazily loaded only when `import.meta.env.DEV`. |
| `src/pages/CourtList.tsx` | Grid of court cards. Name search, city filter from `index.json`, sorted by rating × reviews. |
| `src/pages/CourtDetail.tsx` | Breadcrumb (Courts › City › Name), title and rating, gallery, sidebar (address, phone, website/Facebook, hours, plus code), action bar (Directions / Call / Website), Google Maps iframe, FAQ, "More courts in <city>" (nearest by distance). |
| `src/components/Gallery.tsx`, `CourtCard.tsx`, `Stars.tsx` | UI pieces. |
| `src/data/courts.ts` | Types and hooks: `useCourt(slug)` → `/courts/<slug>/meta.json`, `useCourts()` → `/courts/index.json`. Also `directionsUrl()` and `haversine()`. |
| `src/data/courtFaq.ts` | FAQ and meta description text, shared by the client and the build. |
| `src/data/seo.ts` | `courtTitle()`, `titleCase()`. |
| `vite-plugin-generate-court-pages.ts` | At build time, writes `dist/courts/<slug>.html` and `dist/courts/index.html` from `public/courts`, plus `dist/sitemap.xml`. Only courts with `r2.complete: true` are included. |
| `seo-body.ts` | Shared crawler body HTML and JSON-LD (`SportsActivityLocation`). |
| `vite.config.ts` | Plugins. The `exclude-public-courts` step removes `dist/courts/*/` data folders and `dist/courts/index.json` unless `KEEP_COURTS=1`. |
| `worker.ts` | Serves R2 files for `/courts/**.{json,webp}`. `/courts/<slug>` serves the prebuilt HTML if it exists, otherwise checks R2 `courts/<slug>/meta.json`. If that exists with `r2.complete`, it serves the SPA shell. Otherwise it returns 404 with `X-Robots-Tag: noindex`. Deleted slugs return a 301 to `/courts` (`redirects.json`). Everything else goes to `STATIC`. |
| `wrangler.toml` | `name = "events-ph"`, route `events-ph.com/*`, `STATIC` assets = `./dist` (SPA fallback off, the Worker handles it), `ASSETS` = R2 bucket `events-ph-assets`. |
| `scripts/gmap.ts` | Playwright scraper (see Scraping). |
| `scripts/r2-courts.ts` | `status`, `upload [slug…] [--dry-run] [--concurrency 4]`, `clear <slug…>\|--all`, `pull` (downloads `courts/index.json` and every `courts/*/meta.json` from R2 into `public/courts/`, no photos). Upload order: photos, then `meta.json` with `r2.complete: true`, then `index.json`. |
| `scripts/delete-court.ts` | `delete:court <slug>`, `--list`, `--restore <slug>`, `--dry-run`, `--local-only`. |
| `scripts/deleted.json` | Blocklist by slug and Google place id. It's committed. |
| `scripts/lib/r2.ts` | R2 client (S3 API via `@aws-sdk/client-s3`, credentials from `.env`: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`). |
| `vite-plugin-dev-debug.ts` (phase 2) | `/__debug/*` API used by the debug pages. |

### `meta.json`

```json
{
  "slug": "bgc-pickleball-hub",
  "placeId": "ChIJ…",
  "name": "BGC Pickleball Hub",
  "category": "Pickleball court",
  "rating": 4.6, "reviews": 128,
  "address": "…", "phone": "+63 …", "website": "https://facebook.com/…", "plusCode": "…",
  "hours": { "Monday": "6 AM–10 PM", "…": "…" },
  "city": "Taguig", "province": "Metro Manila",
  "coordinates": { "lat": 14.55, "lng": 121.05 },
  "mapsUrl": "https://www.google.com/maps/place/…",
  "thumbnail": "/courts/bgc-pickleball-hub/1.webp",
  "images": [{ "file": "1.webp", "src": "/courts/bgc-pickleball-hub/1.webp", "source": "https://lh3.googleusercontent.com/…" }],
  "scrapedAt": "2026-11-21T00:00:00Z",
  "r2": { "complete": true, "uploadedAt": "…", "files": { "1.webp": { "key": "courts/bgc-pickleball-hub/1.webp", "bytes": 106254 } } }
}
```

`index.json` is an array of `{ slug, name, rating, reviews, city, province, coordinates, thumbnail, address }`
for every court. The R2 copy only includes `r2.complete` courts.

### Slugs

The slug is the kebab-cased Google name. If it collides with another place id, append the city
(`pickleball-court-cebu-city`), and then `-2`, `-3`. The slug is fixed once created, and re-scrapes
match by `placeId`, not by name.

### Court page actions

- **Directions:** `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>&destination_place_id=<placeId>`
- **Call:** `tel:` link. Hidden if there's no phone.
- **Website:** labelled "Facebook" when the URL is a facebook.com one. Hidden if there's no website.

### Scraping (`scripts/gmap.ts`)

Uses Playwright (Chromium) and sharp.

```bash
bun run scrape:courts "Taguig, Metro Manila" --max 20 --images 6
bun run scrape:courts "Cebu City, Cebu" --in "Mandaue, Cebu" --max 10   # search nearby town, filed under Cebu City
#   flags: --max N (20) --images N (6) --query "pickleball court" --headful --keep-all
```

- It searches Maps for `<query> in <place>`, scrolls the result feed, and opens each result.
- It reads the name, category, rating, reviews, address, phone, website, plus code, hours, coordinates
  (from the URL `!3d…!4d…`) and place id.
- **Filter:** it keeps a place only if its name or category matches `/pickleball/i`. `--keep-all` turns the filter off.
- It downloads up to N photos from the photo viewer at about 1600 px wide, converts them to WebP with sharp,
  and steps quality down (80 → 60) and then size until each one is 200 KB or smaller.
- It skips place ids and slugs that are already in `index.json` or `scripts/deleted.json`.
- It writes `meta.json` with `r2.complete: false` and merges into `public/courts/index.json`.
- The scraper waits 1–3 seconds between places and runs one browser at a time.

### SEO

- Title: `<Name> — Pickleball Court in <City> | events-ph`.
- Description: from `courtFaq.ts` (rating, address, hours summary).
- JSON-LD: `SportsActivityLocation` with `geo`, `address`, `telephone`, `aggregateRating`, `openingHoursSpecification`, `image`.
- `/courts` gets an `ItemList` and a crawler-readable list of links. `sitemap.xml` lists `/courts` and every published court.
- Canonical: `https://events-ph.com/courts/<slug>`.

### Scripts (`package.json`)

```
dev, build, lint, preview          (existing)
worker:dev      → KEEP_COURTS=1 bun run build && wrangler dev --port 8100
deploy          → bun run r2:courts pull && bun run build && wrangler deploy
scrape:courts   → bun scripts/gmap.ts
r2:courts       → bun scripts/r2-courts.ts
delete:court    → bun scripts/delete-court.ts
```

`deploy` runs `r2:courts pull` first, so the prebuilt pages match what's live in R2 and a deploy
doesn't depend on one machine's `public/courts`. `pull` only overwrites a local `meta.json` whose
`r2.complete` is true, so unpublished local edits survive. Deploys run from a laptop with `.env`
holding the R2 credentials. CI is out of scope for now.

### Publish checklist

```bash
bun run scrape:courts "<City>, <Province>"
bun run r2:courts upload
bun run deploy          # prebuild pages for newly published courts
```

### Phase 2: debug pages (dev only)

| Path | Use |
|---|---|
| `/debug/gmap` | Scraper UI: place, max, images, Scrape/Stop, live log, a Delete action for new items. |
| `/debug/images` | Tree (Province → City → court) and search. Add, drop, Replace, Delete, ← → reorder, Cover. "Upload to R2" (one court) and "Batch upload". Removed R2 keys tracked in `meta.r2.removed`. |
| `/debug/courts` | Edit name, phone, website, hours, city or province, and see pending uploads. |

Any local edit sets `r2.complete = false`. A new or replaced photo gets a new file name (the next unused number).

## Decided by the user

- URLs: `https://events-ph.com/courts` and `https://events-ph.com/courts/<court-name>`.
- No affiliate links for now. Court page actions are Directions / Call / Website.
- Approach 3: the full R2 + Worker port, built in two phases, with the debug pages in phase 2.

- Nothing is live on events-ph.com yet. The Worker owns the whole domain.
- The plan creates the Cloudflare resources.

## Cloudflare provisioning (in the plan)

- `wrangler login`, then check that the `events-ph.com` zone is on the account (`wrangler whoami`, Cloudflare API).
  If the domain isn't added yet, the user adds it in the dashboard and points the registrar's nameservers to Cloudflare. That's a manual step.
- `wrangler r2 bucket create events-ph-assets`.
- Create an R2 API token with Object Read & Write on that bucket and put it in `.env` (git-ignored). This is a dashboard step unless the API allows it.
- Worker route or custom domain `events-ph.com` in `wrangler.toml`, added on the first `wrangler deploy`.
- Until the zone is active, test against `wrangler dev` with local R2 (`--local`) and the `*.workers.dev` URL.

## Calls made by the designer (correctable)

- Router: `react-router`. Language: TypeScript for the app, scripts and Worker.
- R2 bucket name `events-ph-assets`, Worker name `events-ph`.
- Slug rule and collision handling as above.
- Pickleball-only filter on name or category.
- City and province come from the place argument passed to the scraper.
- Scale: hundreds of courts, not thousands. A single `index.json` with client-side search and one `sitemap.xml` is fine at that size.
- Deploys from a laptop. `deploy` pulls from R2 first.
- Visual design is new, not a copy of renify.site.

## Left to the builder

- Exact Google Maps selectors. Use `--headful` to tune them.
- Visual design: a new, clean, mobile-first look. The starter `App.css` and counter page are replaced. Don't copy renify.site.
- Test approach for the scraper parsing (fixtures of saved Maps HTML) and the Worker routing.
