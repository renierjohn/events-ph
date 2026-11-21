# Pickleball Courts Directory — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Google Maps scraper that fills `public/courts/`, R2 upload and pull, and a Cloudflare Worker serving `/courts` and `/courts/<slug>` with prebuilt SEO pages on events-ph.com.

**Architecture:** Bun scripts scrape Maps with Playwright into `public/courts/<slug>/{meta.json,N.webp}` plus `public/courts/index.json`, and upload them to R2. A Vite plugin prebuilds HTML for every court where `r2.complete` is true. A TypeScript Worker serves those pages, serves data and photos from R2, and returns 404 or 301 for unknown or deleted slugs. The React SPA (`react-router`) renders the list and detail pages from the R2 JSON.

**Tech Stack:** Bun, Vite 8, React 19 + React Compiler, TypeScript, react-router, vitest, Playwright (Chromium), sharp, @aws-sdk/client-s3, wrangler, Cloudflare Workers + R2.

**Spec:** `docs/superpowers/specs/2026-11-21-pickleball-courts-design.md`

## Global Constraints

- Use bun for everything: `bun install`, `bun run <script>`, `bunx`. Tests run with `bun run test` (vitest), never bare `bun test`.
- URLs: `https://events-ph.com/courts` and `https://events-ph.com/courts/<slug>`. Canonical host `https://events-ph.com`.
- No affiliate links, no `/go/*`, no `trip.json`.
- Court page actions are Directions / Call / Website. The Website button is labelled "Facebook" for facebook.com URLs. Call and Website are hidden when the value is missing.
- Photos are WebP, 200 KB or smaller, at most 6 per court by default. A file name is never reused, and the first image is the cover and the thumbnail.
- R2 bucket `events-ph-assets`. Worker name `events-ph`. Object keys equal the public path minus the leading `/` (`courts/<slug>/1.webp`).
- Production shows only courts whose `meta.json` has `r2.complete: true`. Any local change sets it to `false`.
- `public/courts/` and `.env` are git-ignored. `scripts/deleted.json` is committed.
- Title format: `<Name> — Pickleball Court in <City> | events-ph`.
- Pickleball filter: keep a place only if its name or category matches `/pickleball/i`, unless `--keep-all` is passed.
- `/debug/*` and dev APIs are phase 2. Nothing in phase 1 ships dev tooling in the production bundle.

## Review Focus

1. **Names with ñ or accents, or punctuation** (such as "Parañaque Pickleball & Sports Hub"). The slug must be ASCII kebab-case (`paranaque-pickleball-sports-hub`), never empty, and stable. Owned by Task 2.
2. **Courts with no rating, phone, website, hours or photos.** The page renders, those buttons and fields are hidden, and the JSON-LD omits those keys rather than emitting `null`. Owned by Tasks 8 and 9.
3. **A scrape interrupted mid-court** (Ctrl-C or a timeout). `index.json` never lists a court whose `meta.json` wasn't written, and re-running finishes it. Owned by Task 4.
4. **`deploy` pulls while there are unpublished local edits.** A local `meta.json` with `r2.complete: false` is never overwritten. Owned by Task 5.
5. **A slug that is unknown, deleted, or not yet complete.** It returns 404 + `X-Robots-Tag: noindex`, or 301 to `/courts`. It never serves a page for a court that is half uploaded. Owned by Task 10.

---

## File Structure

```
src/
  main.tsx                    # BrowserRouter
  App.tsx                     # routes: /, /courts, /courts/:slug, *
  index.css                   # new base styles (replace starter)
  types/court.ts              # Court, CourtIndexItem, CourtImage, R2State
  data/courts.ts              # useCourts, useCourt, directionsUrl, websiteLabel, haversine, nearestCourts
  data/courtFaq.ts            # courtFaq(court), courtDescription(court)
  data/seo.ts                 # courtTitle, titleCase, SITE_URL
  pages/Home.tsx  CourtList.tsx  CourtDetail.tsx  NotFound.tsx
  components/CourtCard.tsx  Stars.tsx  Gallery.tsx  CourtActions.tsx
scripts/
  lib/slug.ts                 # slugify, uniqueSlug
  lib/maps.ts                 # parseCoords, parsePlaceId, isPickleball, parseHours, splitPlace
  lib/webp.ts                 # toWebpUnder
  lib/courtsIndex.ts          # toIndexItem, mergeIndex, readIndex, writeIndex
  lib/deleted.ts              # loadDeleted, isDeleted, addDeleted, removeDeleted
  lib/r2.ts                   # r2Client, putObject, getObject, deleteObjects, listKeys
  lib/r2Plan.ts               # planUpload, shouldPullOverwrite
  gmap.ts  r2-courts.ts  delete-court.ts
  deleted.json
seo-body.ts                   # courtJsonLd, courtBodyHtml, listJsonLd, listBodyHtml, sitemapXml
vite-plugin-generate-court-pages.ts
worker.ts                     # fetch handler
worker-route.ts               # routeRequest (pure)
wrangler.toml
tests/                        # mirrors the files above, *.test.ts
```

---

### Task 1: Tooling, types and test runner

**Files:**
- Modify: `package.json`, `.gitignore`, `tsconfig.node.json`
- Create: `vitest.config.ts`, `src/types/court.ts`, `tests/smoke.test.ts`

**Interfaces:**
- Produces, in `src/types/court.ts`:
  - `CourtImage = { file: string; src: string; source: string }`
  - `R2State = { complete: boolean; uploadedAt?: string; files: Record<string, { key: string; bytes: number }>; removed?: string[] }`
  - `Court = { slug; placeId; name; category; rating: number|null; reviews: number|null; address: string|null; phone: string|null; website: string|null; plusCode: string|null; hours: Record<string,string>|null; city; province; coordinates: {lat:number;lng:number}; mapsUrl; thumbnail: string|null; images: CourtImage[]; scrapedAt: string; r2: R2State }`
  - `CourtIndexItem = Pick<Court,'slug'|'name'|'rating'|'reviews'|'city'|'province'|'coordinates'|'thumbnail'|'address'>`

- [ ] **Step 1:** Install the dependencies. `bun add react-router`, then `bun add -d vitest @testing-library/react jsdom playwright sharp @aws-sdk/client-s3 wrangler @cloudflare/workers-types`, then `bunx playwright install chromium`.
- [ ] **Step 2:** Add the scripts to `package.json`: `"test": "vitest run"`, `"scrape:courts": "bun scripts/gmap.ts"`, `"r2:courts": "bun scripts/r2-courts.ts"`, `"delete:court": "bun scripts/delete-court.ts"`, `"worker:dev": "KEEP_COURTS=1 bun run build && wrangler dev --port 8100"`, `"deploy": "bun run r2:courts pull && bun run build && wrangler deploy"`.
- [ ] **Step 3:** Append `public/courts/`, `.env`, `.wrangler/` to `.gitignore`. Create `.env.example` with `R2_ACCOUNT_ID= R2_ACCESS_KEY_ID= R2_SECRET_ACCESS_KEY= R2_BUCKET=events-ph-assets`, one per line.
- [ ] **Step 4:** Add `vitest.config.ts` (`environment: 'node'`, `include: ['tests/**/*.test.ts?(x)']`). Add `scripts/`, `seo-body.ts`, `vite-plugin-*.ts`, `worker*.ts` and `tests/` to `tsconfig.node.json` `include`.
- [ ] **Step 5:** Write `src/types/court.ts` as above. Write `tests/smoke.test.ts` with `expect(1).toBe(1)`.
- [ ] **Step 6:** Run `bun run test && bun run build | tail -20`. Expected: 1 passed and the build succeeds.
- [ ] **Step 7:** Commit with the message `chore: add tooling and court types`.

### Task 2: Slugs

**Files:** Create `scripts/lib/slug.ts`, `tests/slug.test.ts`

**Interfaces:**
- Produces `slugify(name: string): string` and `uniqueSlug(name: string, city: string, placeId: string, taken: Map<string,string>): string`. `taken` maps slug to placeId.

- [ ] **Step 1: Write the failing tests:**
  - `slugify('Parañaque Pickleball & Sports Hub') === 'paranaque-pickleball-sports-hub'`
  - `slugify('  BGC  Pickleball—Hub!! ') === 'bgc-pickleball-hub'`
  - `slugify('🏓') === 'court'` (it's never empty)
  - `uniqueSlug('Pickleball Court','Cebu City','P2', new Map([['pickleball-court','P1']])) === 'pickleball-court-cebu-city'`
  - With both `pickleball-court` and `pickleball-court-cebu-city` taken by other ids, it returns `'pickleball-court-cebu-city-2'`.
  - If the existing slug maps to the same placeId, it returns that slug unchanged.
- [ ] **Step 2:** Run `bun run test tests/slug.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement it. Use NFKD normalize, then strip combining marks, lowercase, replace non-`[a-z0-9]` runs with `-`, and trim the dashes.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit with the message `feat: court slugs`.

### Task 3: Maps parsing and WebP helpers

**Files:** Create `scripts/lib/maps.ts`, `scripts/lib/webp.ts`, `tests/maps.test.ts`, `tests/webp.test.ts`

**Interfaces:**
- `parseCoords(url: string): {lat:number;lng:number} | null` reads the `!3d<lat>!4d<lng>` pair, falling back to `@<lat>,<lng>`.
- `parsePlaceId(url: string): string | null` reads the `!19s<ChIJ…>` segment, falling back to `!1s<0x…:0x…>`.
- `isPickleball(name: string, category: string | null): boolean`
- `parseHours(rows: Array<[string,string]>): Record<string,string> | null` normalizes day names to `Monday`…`Sunday` and returns null when the rows are empty.
- `splitPlace(place: string): { city: string; province: string }`. For example, `'Taguig, Metro Manila'` gives `{city:'Taguig', province:'Metro Manila'}`. When there's only one part, the province is `''`.
- `toWebpUnder(input: Buffer, maxBytes = 200_000): Promise<Buffer>`

- [ ] **Step 1: Write the failing tests:**
  - A URL containing `!3d14.5501!4d121.0502` gives `{lat:14.5501,lng:121.0502}`.
  - A URL with no coordinates gives `null`.
  - `isPickleball('BGC Hub','Pickleball court')` is true, `isPickleball('Toby\'s Sports','Sporting goods store')` is false, and `isPickleball('Pickleball Zone', null)` is true.
  - `parseHours([['monday','6 AM–10 PM']])` gives `{Monday:'6 AM–10 PM'}`, and `parseHours([])` gives `null`.
  - `splitPlace('Cebu City, Cebu, Philippines')` gives `{city:'Cebu City', province:'Cebu'}`. A trailing `Philippines` is dropped.
  - `toWebpUnder` on a 3000×2000 noise PNG made with sharp returns a buffer of 200 000 bytes or less whose `sharp().metadata().format === 'webp'`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement them. `toWebpUnder` resizes to 1600 px width (never enlarging), then tries quality 80, 70 and 60, then scales the width by 0.8 at quality 60 until the output fits.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5:** Commit with the message `feat: maps parsing and webp helpers`.

### Task 4: Index, deleted list and the scraper CLI

**Files:** Create `scripts/lib/courtsIndex.ts`, `scripts/lib/deleted.ts`, `scripts/deleted.json` (`{"slugs":[],"placeIds":[]}`), `scripts/gmap.ts`, `tests/courtsIndex.test.ts`, `tests/deleted.test.ts`

**Interfaces:**
- `toIndexItem(c: Court): CourtIndexItem`
- `mergeIndex(existing: CourtIndexItem[], added: CourtIndexItem[]): CourtIndexItem[]` replaces items by slug, then sorts by name.
- `readIndex(dir: string): CourtIndexItem[]` returns `[]` when the file is missing. `writeIndex(dir: string, items: CourtIndexItem[]): void` writes atomically (tmp file, then rename).
- `loadDeleted(path?)`, `isDeleted(d, {slug, placeId}): boolean`, `addDeleted(d, slug, placeId)`, `removeDeleted(d, slug)`.
- The CLI is `bun run scrape:courts "<place>" [--in "<search place>"] [--max 20] [--images 6] [--query "pickleball court"] [--headful] [--keep-all]`.

- [ ] **Step 1: Write the failing tests:**
  - `mergeIndex` with an existing slug replaces that item, does not duplicate it, and returns the result sorted by name.
  - `writeIndex` followed by `readIndex` round-trips the data. `readIndex` on an empty temp dir returns `[]`.
  - `isDeleted` matches by slug or by placeId. After `removeDeleted`, it's false.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Then implement until they pass.
- [ ] **Step 3:** Implement `scripts/gmap.ts`:
  1. Open `https://www.google.com/maps/search/<query> in <--in or place>` and scroll `div[role=feed]` until there are `--max` candidate links or the feed ends.
  2. For each link, skip it if `isDeleted` matches or if its placeId is already in the index.
  3. Open the place and read the name, category, rating, reviews, address, phone, website, plus code and hours rows. Read the coordinates and placeId from `page.url()`.
  4. Apply `isPickleball` unless `--keep-all` is set.
  5. Use `uniqueSlug` against the current index.
  6. Download up to `--images` photos from the photos panel (`=w1600` URLs), convert each with `toWebpUnder`, and write `1.webp…N.webp`.
  7. Write `meta.json` with `r2:{complete:false,files:{}}` and `thumbnail` set to the first image or null.
  8. **Only after that**, run `writeIndex(mergeIndex(...))`. That keeps an interrupted run from listing a court with no `meta.json`.
  9. Sleep for a random 1–3 s between places.
  10. Print one line per court: `+ <slug> (<n> photos)` / `- skip <name>: <reason>`.
  - If a court's folder exists without a `meta.json`, delete it before scraping that court again.
- [ ] **Step 4:** Verify by hand with `bun run scrape:courts "Taguig, Metro Manila" --max 3 --images 2 --headful`. Expected: 1–3 folders in `public/courts/`, each with `meta.json` and photos of 200 KB or less (`ls -l`), and `index.json` lists them. Run the same command again. Expected: every place is printed as `skip … already scraped`.
- [ ] **Step 5:** Commit with the message `feat: google maps court scraper`.

### Task 5: R2 upload, status, clear and pull

**Files:** Create `scripts/lib/r2.ts`, `scripts/lib/r2Plan.ts`, `scripts/r2-courts.ts`, `tests/r2Plan.test.ts`

**Interfaces:**
- `planUpload(c: Court, localFiles: Array<{file:string;bytes:number}>): { put: string[]; remove: string[] }`. `put` holds the files missing from `r2.files` or with different bytes, plus `meta.json`. `remove` is `r2.removed ?? []`.
- `shouldPullOverwrite(local: Court | null, remote: Court): boolean` returns true when local is null, or when `local.r2.complete === true`.
- `r2.ts` reads the credentials from `.env` (Bun loads it automatically) and exposes `putObject(key, body, contentType)`, `getObject(key): Promise<Buffer|null>`, `deleteObjects(keys)` and `listKeys(prefix)`.
- The CLI provides:
  - `status`: one line per court, `✓ slug` / `✗ slug (pending)`.
  - `upload [slug…] [--dry-run] [--concurrency 4]`: photos first, then delete the `remove` keys, then `meta.json` with `r2.complete:true, uploadedAt, files`, written both to R2 and locally. At the end, upload `courts/index.json` built only from complete courts.
  - `clear <slug…>|--all`: sets `r2.complete=false` and `files={}`.
  - `pull`: writes `courts/index.json` locally, merged with local-only items. For each remote `courts/*/meta.json`, it writes the local copy when `shouldPullOverwrite` allows it. It never pulls photos.

- [ ] **Step 1: Write the failing tests:**
  - With no `r2.files`, `planUpload` puts every image plus `meta.json`.
  - With identical bytes, `planUpload` puts only `meta.json`.
  - With `r2.removed:['courts/x/2.webp']`, `planUpload` returns that key in `remove`.
  - `shouldPullOverwrite({..., r2:{complete:false}}, remote) === false`.
  - `shouldPullOverwrite(null, remote) === true`.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement until they pass.
- [ ] **Step 3:** Implement `r2.ts` and the CLI. Set content types to `image/webp` and `application/json`.
- [ ] **Step 4:** Verify with `bun run r2:courts upload --dry-run`. Expected: the planned keys are listed and nothing is sent. The real upload is verified in Task 11, once the bucket exists.
- [ ] **Step 5:** Commit with the message `feat: r2 upload, status, clear, pull`.

### Task 6: Delete CLI

**Files:** Create `scripts/delete-court.ts`

**Interfaces:**
- `bun run delete:court <slug> [--dry-run] [--local-only] [--yes]`, `--list`, `--restore <slug>`.
- It consumes `deleted.ts`, `courtsIndex.ts`, and `r2.ts` (`listKeys`, `deleteObjects`, `putObject`).

- [ ] **Step 1:** Implement it.
  - **delete:** confirm unless `--yes`. Then, unless `--local-only`, delete the R2 keys `courts/<slug>/*`. Remove the local folder and the index entry, upload the complete-only index again, and `addDeleted(slug, placeId)`.
  - **`--list`:** prints `deleted.json`.
  - **`--restore`:** calls `removeDeleted`.
- [ ] **Step 2:** Verify with `bun run delete:court <a slug from Task 4> --local-only --yes`, then `bun run scrape:courts` with the same place. Expected: the folder is gone, it's removed from `index.json`, and the re-scrape prints `skip … deleted`. Then run `--restore <slug>`.
- [ ] **Step 3:** Commit with the message `feat: delete-court cli`.

### Task 7: Router, data hooks, Home and CourtList

**Files:** Modify `src/main.tsx`, `src/App.tsx`, `src/index.css`. Delete `src/App.css`, `src/assets/*`. Create `src/data/courts.ts`, `src/data/seo.ts`, `src/pages/Home.tsx`, `src/pages/CourtList.tsx`, `src/pages/NotFound.tsx`, `src/components/CourtCard.tsx`, `src/components/Stars.tsx`, `tests/courts.test.ts`

**Interfaces:**
- `useCourts(): { courts: CourtIndexItem[] | null; error: boolean }` fetches `/courts/index.json`.
- `useCourt(slug): { court: Court | null; error: boolean; notFound: boolean }` fetches `/courts/<slug>/meta.json`. A 404 sets `notFound`.
- `filterCourts(items, q: string, city: string): CourtIndexItem[]` matches the name case-insensitively and without accents. An empty `city` means all cities. The result is sorted by `(rating ?? 0) * Math.log10((reviews ?? 0) + 1)` descending.
- `seo.ts` provides `SITE_URL = 'https://events-ph.com'`, `titleCase(s)` and `courtTitle(c) => \`${c.name} — Pickleball Court in ${c.city} | events-ph\``.
- Routes: `/` → Home (heading and a link to `/courts`), `/courts` → CourtList, `/courts/:slug` → CourtDetail (Task 8), `*` → NotFound.
- `CourtCard` takes `{ court: CourtIndexItem }` and renders the thumbnail (or a placeholder if null), name, `Stars` (hidden when the rating is null), review count and city, all linking to `/courts/<slug>`.

- [ ] **Step 1: Write the failing tests** for `filterCourts`:
  - `q='paranaque'` matches `'Parañaque Hub'`.
  - The city filter is exact.
  - A null rating sorts last.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement until they pass.
- [ ] **Step 3:** Build the pages. CourtList has a search box, a city `<select>` populated from the distinct cities, and a responsive card grid. It sets `document.title` to `Pickleball Courts in the Philippines | events-ph`. Write new mobile-first base styles in `index.css`.
- [ ] **Step 4:** Verify by running `bun run dev` and opening `http://localhost:5173/courts`. Expected: the scraped courts show, search and city filtering work, and there are no console errors.
- [ ] **Step 5:** Commit with the message `feat: courts list page and routing`.

### Task 8: CourtDetail page

**Files:** Create `src/pages/CourtDetail.tsx`, `src/components/Gallery.tsx`, `src/components/CourtActions.tsx`, `src/data/courtFaq.ts`. Modify `src/data/courts.ts`, `tests/courts.test.ts`. Create `tests/CourtDetail.test.tsx`.

**Interfaces:**
- `directionsUrl(c): string` returns `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>&destination_place_id=<placeId>`.
- `websiteLabel(url: string): 'Facebook' | 'Website'`. It returns `'Facebook'` when the host ends with `facebook.com` or `fb.com`.
- `haversine(a, b): number` returns kilometres.
- `nearestCourts(c: Court, all: CourtIndexItem[], n = 6): CourtIndexItem[]` excludes `c.slug` and sorts by distance, restricted to the same city.
- `courtFaq(c): Array<{q:string;a:string}>` and `courtDescription(c): string`. Each FAQ item is skipped when its data is missing (hours, phone, rating).
- The page layout is:
  - Breadcrumb: Courts › City › Name.
  - h1 with the name, `Stars`, and the review count.
  - `Gallery`, which renders the images with a lightbox and nothing when there are none.
  - Sidebar with the address, phone, website, hours table and plus code.
  - `CourtActions`.
  - Maps iframe: `https://maps.google.com/maps?q=<lat>,<lng>&z=16&output=embed`, lazy-loaded.
  - FAQ.
  - "More courts in <city>".
- If `notFound` is set, the page renders NotFound.

- [ ] **Step 1: Write the failing tests:**
  - `websiteLabel('https://www.facebook.com/x') === 'Facebook'`, and `websiteLabel('https://x.ph') === 'Website'`.
  - `directionsUrl` matches the exact string above for a fixture court.
  - Manila to Cebu with `haversine` is between 560 and 575 km.
  - `nearestCourts` excludes itself and other cities.
  - Render `CourtActions` with jsdom (`// @vitest-environment jsdom`) using a court whose phone and website are null. Only the "Directions" link is present.
  - `courtFaq` for a court with no hours has no question that contains "open".
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement until they pass.
- [ ] **Step 3:** Verify by opening `/courts/<slug>` in dev. Expected: the gallery, actions, map, FAQ and nearby courts render. Also edit one local `meta.json` to null its phone, website and hours, then confirm the page still renders without them.
- [ ] **Step 4:** Commit with the message `feat: court detail page`.

### Task 9: SEO prebuild and sitemap

**Files:** Create `seo-body.ts`, `vite-plugin-generate-court-pages.ts`, `tests/seo.test.ts`. Modify `vite.config.ts`.

**Interfaces:**
- `courtJsonLd(c): object` returns `@type: 'SportsActivityLocation'`, `name`, `url`, `geo`, `address`, and `image` (absolute URLs). It includes `telephone`, `aggregateRating` and `openingHoursSpecification` **only when the data exists**.
- `courtBodyHtml(c): string`, `listJsonLd(items): object` (`ItemList`), `listBodyHtml(items): string`, `sitemapXml(slugs: string[]): string`.
- The plugin's `closeBundle`:
  1. Reads `public/courts/*/meta.json` where `r2.complete === true`.
  2. For each one, takes `dist/index.html` and injects the `<title>`, meta description, canonical, og:title/og:description/og:image (absolute), a JSON-LD `<script>`, and the crawler body inside `#root`. It writes the result to `dist/courts/<slug>.html`.
  3. Does the same for `dist/courts/index.html`.
  4. Writes `dist/sitemap.xml` with `/`, `/courts`, and every court.
  5. Writes `dist/redirects.json` (`{ "<slug>": "/courts" }`) from `scripts/deleted.json`.
- `vite.config.ts` also adds an `exclude-public-courts` plugin. Unless `KEEP_COURTS=1`, it removes `dist/courts/*/` folders and `dist/courts/index.json`, but keeps the `*.html` files.
- All text inserted into HTML is escaped. Every place that inserts JSON-LD escapes `<` as `<`.

- [ ] **Step 1: Write the failing tests:**
  - For a court with null rating, phone and hours, `courtJsonLd` has no `aggregateRating`, `telephone` or `openingHoursSpecification` keys.
  - Given the name `A </script><b>`, the output contains no raw `</script>` inside the JSON-LD.
  - `sitemapXml(['a'])` contains `<loc>https://events-ph.com/courts/a</loc>`.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement until they pass.
- [ ] **Step 3:** Verify with `bun run build | tail -20 && ls dist/courts && grep -c SportsActivityLocation dist/courts/*.html`. Expected: one HTML file per complete court, and no meta.json or webp files under `dist/courts`. Run `KEEP_COURTS=1 bun run build`. Expected: the data folders are kept. If no court is complete yet, set `r2.complete:true` in one local meta.json temporarily for this check, then revert it.
- [ ] **Step 4:** Commit with the message `feat: prebuilt court pages and sitemap`.

### Task 10: Worker

**Files:** Create `worker-route.ts`, `worker.ts`, `wrangler.toml`, `tests/worker-route.test.ts`

**Interfaces:**
- `routeRequest(pathname: string): { kind: 'r2'; key: string } | { kind: 'court'; slug: string } | { kind: 'static' }`
  - `/courts/index.json` and `/courts/<slug>/<file>.(json|webp)` give `r2` with the key minus the leading `/`.
  - `/courts/<slug>` (no extension, and an optional trailing slash) gives `court`.
  - Everything else, including `/courts` and `/courts/`, gives `static`.
  - Path traversal (`..`) gives `static`.
- `worker.ts` `fetch(req, env: { STATIC: Fetcher; ASSETS: R2Bucket })`:
  - **r2:** `ASSETS.get(key)`. Return 404 if it's missing. Photos get `cache-control: public, max-age=31536000, immutable`. JSON gets `public, max-age=300`.
  - **court:**
    1. If the slug is in `redirects.json` (fetched from STATIC), return a 301 to `/courts`.
    2. Otherwise, if `STATIC` has `/courts/<slug>.html`, serve it.
    3. Otherwise, if R2 `courts/<slug>/meta.json` exists with `r2.complete`, serve `/index.html`.
    4. Otherwise, return `/index.html` with status 404 and `X-Robots-Tag: noindex`.
  - **static:** `STATIC.fetch(req)`. If that returns 404 and the path has no extension, return `/index.html` with status 404 and `noindex`. `/courts` and `/` resolve to the prebuilt `courts/index.html` and `index.html`.
- `wrangler.toml`:
  ```toml
  name = "events-ph"
  main = "worker.ts"
  compatibility_date = "2026-11-01"
  routes = [{ pattern = "events-ph.com", custom_domain = true }]
  [assets]
  directory = "./dist"
  binding = "STATIC"
  run_worker_first = true
  not_found_handling = "none"
  [[r2_buckets]]
  binding = "ASSETS"
  bucket_name = "events-ph-assets"
  ```

- [ ] **Step 1: Write the failing tests** for `routeRequest`:
  - `/courts/bgc/1.webp` gives `{kind:'r2', key:'courts/bgc/1.webp'}`.
  - `/courts/index.json` gives `r2`.
  - `/courts/bgc` and `/courts/bgc/` give `{kind:'court', slug:'bgc'}`.
  - `/courts`, `/courts/`, `/`, and `/assets/x.js` give `static`.
  - `/courts/../x.json` gives `static`.
- [ ] **Step 2:** Run the tests. Expected: FAIL. Implement until they pass.
- [ ] **Step 3:** Verify locally with `bunx wrangler r2 object put events-ph-assets/courts/index.json --file public/courts/index.json --local` (plus one court's meta.json and photo, with `--local`), then `bun run worker:dev`. Then run:
  - `curl -sI localhost:8100/courts/<slug>`: expect 200.
  - `curl -sI localhost:8100/courts/nope`: expect 404 and `x-robots-tag: noindex`.
  - `curl -sI localhost:8100/courts/<slug>/1.webp`: expect 200, `image/webp`, and `immutable`.
- [ ] **Step 4:** Commit with the message `feat: cloudflare worker`.

### Task 11: Provision Cloudflare, publish and deploy

**Files:** Create `README.md` (replacing the template). It covers the run, scrape, publish and deploy commands from the spec's checklist.

- [ ] **Step 1:** Run `bunx wrangler login`, then `bunx wrangler whoami`. Check the zone with `curl -s -H "Authorization: Bearer …" "https://api.cloudflare.com/client/v4/zones?name=events-ph.com"`, or check the dashboard. **If the zone is missing, stop and ask the user** to add events-ph.com in the dashboard and update the registrar's nameservers.
- [ ] **Step 2:** Run `bunx wrangler r2 bucket create events-ph-assets`. Expected: created, or it already exists.
- [ ] **Step 3:** Ask the user to create an R2 API token (Object Read & Write, scoped to `events-ph-assets`) and fill in `.env` from `.env.example`. Then run `bun run r2:courts upload` and `bun run r2:courts status`. Expected: every court shows `✓`, and `bunx wrangler r2 object get events-ph-assets/courts/index.json --remote --pipe | head -c 200` shows JSON.
- [ ] **Step 4:** Run `bun run deploy | tail -30`. Expected: the deploy succeeds and the custom domain is attached. Then run:
  - `curl -sI https://events-ph.com/courts`: expect 200.
  - `curl -sI https://events-ph.com/courts/<slug>`: expect 200 with a canonical in the body.
  - `curl -sI https://events-ph.com/courts/nope`: expect 404 and `noindex`.
  - `curl -s https://events-ph.com/sitemap.xml | head`.
  - If DNS isn't active yet, run the same checks against the `*.workers.dev` URL printed by the deploy.
- [ ] **Step 5:** Commit with the message `docs: README for courts pipeline`.
