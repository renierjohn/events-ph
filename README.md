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
cp .env.example .env     # fill in the R2 API token (Object Read & Write on events-ph-assets)
```

## Run locally

```bash
bun run dev           # Vite at http://localhost:5173; shows every local court, published or not
bun run worker:dev    # production view through the Worker at http://localhost:8100 (local R2)
bun run test
```

## Scrape courts

```bash
bun run scrape:courts --login                                  # once: sign in to Google (see below)
bun run scrape:courts "Taguig, Metro Manila" --max 20 --images 6
bun run scrape:courts "Cebu City, Cebu" --in "Mandaue, Cebu" --max 10   # search a nearby town, filed under Cebu City
#   flags: --max N (20) --images N (6) --query "pickleball court" --headful --keep-all
```

- Signed out, Google Maps shows a "limited view": 1 photo, no review count, and today's hours only.
  `--login` opens a browser so you can sign in. The session is kept in `.playwright-profile/` (git-ignored).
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

## Troubleshooting

| Symptom | Check |
|---|---|
| A court page shows a 404 in production | `bun run r2:courts status`. If it's ✗, run `bun run r2:courts upload <slug>`. |
| A court shows, but has no SEO HTML | It was published after the last deploy. Run `bun run deploy`. |
| A court redirects to `/courts` | It's in `scripts/deleted.json` (`bun run delete:court --list`). |
| The scraper finds no results or no photos | Run with `--headful`, check whether you're signed out (limited view), and update the selectors in `scripts/gmap.ts`. |
| R2 commands fail with "missing R2_…" | Fill in `.env` (see `.env.example`). |
