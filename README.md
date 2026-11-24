# events-ph — Pickleball Courts Directory

A directory of pickleball courts in the Philippines, built from Google Maps data.

- `https://events-ph.com/courts` lists every court, with search and a city filter.
- `https://events-ph.com/courts/<slug>` is one court's page, with photos, hours, a map, and Directions / Call / Website buttons.

Design: `docs/superpowers/specs/2026-11-21-pickleball-courts-design.md`

## Data flow

```
Google Maps ──(scripts/gmap.ts)──▶ public/courts/<slug>/{meta.json, N.webp}, public/courts/index.json
                                          ▼
                 scripts/r2-courts.ts upload ──▶ R2 bucket "events-ph-assets" (courts/<slug>/…)
                                                          │
Browser ── GET /courts/<slug> ──▶ worker.ts ──▶ dist/courts/<slug>.html (prebuilt) or SPA shell or 404
        ── GET /courts/<slug>/meta.json, N.webp, /courts/index.json ──▶ worker.ts ──▶ R2
```

`public/courts/` is git-ignored. It's the local working copy, and R2 is the live copy. Production only shows courts whose
`meta.json` has `r2.complete: true`. Any local change sets it back to `false` until you upload again.

## Setup

```bash
bun install
bunx playwright install chromium
bunx wrangler login      # all R2 commands (and deploy) use this login; no .env keys
```

## Run locally

```bash
bun run dev           # Vite at http://localhost:5173; shows every local court, published or not
bun run build:preview # build pages for ALL local courts, including ones not uploaded yet (never deploy this)
bun run worker:dev    # build:preview + the Worker at http://localhost:8100
bun run test
```

## Scrape courts

```bash
bun run scrape:courts "Taguig, Metro Manila" --max 20 --images 6
bun run scrape:courts "Cebu City, Cebu" --in "Mandaue, Cebu" --max 10   # search a nearby town, filed under Cebu City
#   flags: --max N (20) --images N (6) --query "pickleball court" --headful --keep-all
```

- No Google sign-in is needed. The scraper sends a normal desktop Chrome user agent, because Playwright's default
  ("HeadlessChrome") gets Google's reduced page (1 photo, no review count, today's hours only). It warns when a page
  still comes back reduced.
- Installed Google Chrome is used when present. `SCRAPE_BROWSER=chromium` forces Playwright's bundled browser.
  `--login` (optional) opens it to sign in to Google.
- `bun run scrape:courts --refresh [slug ...]` re-scrapes courts you already have, or every court when you give no slug.
  - The slug and the city and province you filed it under stay the same.
  - Everything else is refreshed from Google. New photos replace the old ones, and old photos on R2 are deleted on the
    next upload.
  - If Google returns its reduced page, a refresh never makes a court poorer: missing values, shorter hours and fewer
    photos keep what was there.
  - The court is marked pending, so upload it again afterwards.
- The first argument sets the court's city and province (`"City, Province"`).
- Only places whose name or category mentions "pickleball" are kept, unless you pass `--keep-all`.
- Re-runs merge into `index.json`. Known place ids, and anything in `scripts/deleted.json`, are skipped.
- Use `--headful` when Maps changes its layout, so you can watch what the browser does.

## Remove a court

```bash
bun run delete:court <slug> [--dry-run] [--local-only] [--yes]
bun run delete:court --list
bun run delete:court --restore <slug>     # allow re-scraping
```

This deletes the R2 objects and the local folder, re-uploads the index, and blocklists the court. After the next
deploy, the old URL returns a 301 to `/courts`.

## Publish

```bash
bun run r2:courts status
bun run r2:courts upload [slug ...] [--dry-run]    # photos, then meta.json (r2.complete: true), then index.json
bun run deploy                                     # r2:courts pull → build (prebuilt pages + sitemap) → wrangler deploy
```

`deploy` first pulls every published `meta.json` from R2, so the prebuilt pages match what's live. Local files
with unpublished edits (`r2.complete: false`) are never overwritten. A court uploaded after the last deploy still shows
up through the SPA, but it only gets a prebuilt SEO page on the next deploy.

## Debug pages (dev only)

Run `bun run dev` and open `http://localhost:5173/debug`. These pages and their `/__debug/*` API exist only in the
dev server. A production build contains none of them.

| Path | Use |
|---|---|
| `/debug/gmap` | Scraper UI. Enter a place ("City, Province"), an optional nearby town to search in, max courts and max images, then click "Scrape". The log streams live, and "Stop" kills the job. New courts are listed with Open, Photos and Delete actions. |
| `/debug/images` | Photo manager. Browse the tree (Province → City → court) or search. Use "Add photos" or drop files onto the editor; each photo has "Replace", "Delete", ← → and "Cover". "Upload to R2" publishes one court, and "Batch upload to R2" publishes every pending court. |
| `/debug/courts` | A table of local courts, with "Pending only" to filter. Click a court to edit its name, category, phone, website, address, city, province and opening hours, then click "Save". "Delete" asks for confirmation in the page. |
| `/debug/seo` | Audit of the built HTML in `dist/`, filtered by scope (all, home, list, court). Run `bun run build` first. |

- Every edit sets `r2.complete = false`. Production keeps the last published version until you upload again.
- New and replaced photos get a new content-hash file name. A photo removed from a published court is deleted from R2 on
  the next upload.
- Only one scrape, upload or delete job runs at a time.

## Paddle catalog

`public/paddle.json` contains 101 supplied paddle records across 11 brands. Numeric prices and exchange rates are
preserved from the source table. Each record has a stable `id`, brand, model, original price/currency, PHP exchange
rate and price, specs, product reference label, and source URL. Reference labels are not image URLs.

Open `/debug/paddle` in the Vite dev server to search, add, edit, or confirm deletion of a paddle. Changes save locally;
use **Upload to R2** to publish the whole catalog. PHP prices change only when edited or explicitly calculated.

The homepage features the first paddle from each of six distinct brands in catalog order. Its single-row carousel
shows four cards on desktop and two on phones, with automatic scrolling, manual controls, and reduced-motion support.
There are no rating or ranking fields in the supplied catalog.

Use **Images** on a paddle to search Google Images, preview candidates, and import a selected image. Direct image URLs
and local JPEG/PNG/WebP/AVIF uploads are also supported. Images are optimized to WebP under 200 kB in
`public/paddles/<id>/`, with source URLs retained in the paddle's optional `image` metadata. Existing images can be removed.
Google may require verification; the scraper reports this and never bypasses it. Use **Open Google Images**, URL import,
or file upload when automated search is unavailable.

```sh
bun run scrape:paddle-images "Sypik Triton 5 Pro Ultimate" --max 8 --out /tmp/paddle-images.json
bun run scrape:paddle-images --id <paddle-id> --save-first  # explicitly import the first result locally
```

```sh
bun run r2:paddles --dry-run  # validate without changing R2
bun run r2:paddles           # upload/verify images first, then paddle.json
bun run paddles:summary      # write public/paddle-summary.json ({ id, specs }) for the paddle-compare model
bun run r2:misspell          # publish public/misspell.json ("Did you mean" on /courts)
```

`r2:paddles` and `r2:misspell` upload through your Wrangler login (`bunx wrangler login`). Edit both in `/debug/paddle` and `/debug/misspell`.
Uploads target `R2_BUCKET` (default `events-ph-assets`), image keys `paddles/<id>/<file>.webp`, and catalog key `paddle.json`.
Every object is downloaded to verify SHA-256 before publishing the catalog. Missing local image files prevent upload.
The Worker serves `/paddle.json` and `/paddles/...` from R2 after deployment. Production bundles exclude the debug editor
and local catalog/image fallbacks.

## SEO audit

```bash
bun run build && bun run seo:audit    # exits 1 if any page has an error
```

- **Errors:** missing title, description, canonical, viewport or og:image; a relative og:image; noindex; an image without
  alt; invalid JSON-LD.
- **Warnings:** title over 65 or under 25 chars, description over 160 or under 70 chars, canonical or og:url mismatch,
  heading skips, h1 count other than 1.

## Troubleshooting

| Symptom | Check |
|---|---|
| A court page shows a 404 in production | `bun run r2:courts status`. If it's ✗, run `bun run r2:courts upload <slug>`. |
| A court shows, but has no SEO HTML | It was published after the last deploy. Run `bun run deploy`. |
| `bun run build` says "skipped N court(s) not uploaded to R2" | Expected: production builds only include uploaded courts. Run `bun run r2:courts upload`, or use `bun run build:preview` to preview locally. |
| A court redirects to `/courts` | It's in `scripts/deleted.json` (`bun run delete:court --list`). |
| The scraper finds no results or no photos | Run with `--headful`, check whether you're signed out (limited view), and update the selectors in `scripts/gmap.ts`. |
| R2 commands fail with "Not logged in to Cloudflare" | Run `bunx wrangler login`. With several accounts, set `CLOUDFLARE_ACCOUNT_ID`. |
