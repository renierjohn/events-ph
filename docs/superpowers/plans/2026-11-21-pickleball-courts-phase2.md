# Pickleball Courts Directory — Phase 2 (Debug Pages) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Dev-only `/debug/*` pages for scraping, photo management, court data edits, and an SEO audit, backed by a `/__debug/*` API in the Vite dev server.

**Architecture:** `vite-plugin-dev-debug.ts` (`apply: 'serve'`) mounts a JSON API under `/__debug/*`. File mutations go through pure helpers in `scripts/lib/devCourts.ts`, which are unit-tested. Long jobs (scrape, upload, delete) run the existing CLIs as child processes through `scripts/lib/devJobs.ts`, and the page streams their log. The React pages live in `src/debug/` and are lazy-loaded only when `import.meta.env.DEV`, so a production build contains none of them.

**Tech Stack:** Same as phase 1, plus Server-Sent Events for job logs.

**Spec:** `docs/superpowers/specs/2026-11-21-pickleball-courts-design.md` (section "Phase 2: debug pages"), plus the SEO audit from `FILE_STRUCTURE.md` §6.

## Global Constraints

- Nothing under `src/debug/` or `/__debug/` may ship in `dist/`. Verify by grepping the build output.
- Any local edit sets `r2.complete = false`.
- A new or replaced photo gets a new file name (`photoFileName`, content-addressed). Names are never reused.
- A removed or replaced photo that exists on R2 (it's in `r2.files`) is added to `r2.removed` as `courts/<slug>/<file>`.
- The first image is the cover, and `thumbnail` always equals `images[0]?.src ?? null`.
- Edits keep `public/courts/index.json` in sync (`toIndexItem` + `mergeIndex`).
- Every slug coming from a URL is checked with `isValidSlug`, and every file name with `/^[0-9a-f]{10}\.webp$|^\d+\.webp$/`.
- Theme: reuse the classes in `src/index.css` (`.btn`, `.card`, `.chip`, `.filters`).

## Review Focus

1. **A path-traversal slug or file name sent to the API** (`..`, `a/b`) gets a 400, and no file outside `public/courts/<slug>/` is touched. Owned by Task 1 (validation) and Task 2 (route).
2. **Deleting the cover photo:** the next image becomes the cover and the thumbnail. With no images left, `thumbnail` is null. Owned by Task 1.
3. **Replacing a photo that is already on R2:** the old key is queued in `r2.removed` and the position is kept. Owned by Task 1.
4. **Two scrapes started at once:** the second gets a 409 instead of two Chromium instances fighting over the profile directory. Owned by Task 2.
5. **Production build:** no `__debug` strings or debug chunks appear in `dist/`. Owned by Task 3.

---

### Task 1: Pure court edit helpers

**Files:** Create `scripts/lib/devCourts.ts`, `tests/devCourts.test.ts`

**Interfaces:**
- `type CourtPatch = Partial<Pick<Court,'name'|'category'|'phone'|'website'|'hours'|'city'|'province'|'address'>>`
- `applyPatch(c: Court, p: CourtPatch): Court` trims strings, turns empty strings into null (but `name` and `city` are required, so an empty value there throws), and passes `website` through `safeUrl`. Sets `r2.complete=false`.
- `addImage(c: Court, file: string, source: string): Court` skips duplicates and appends.
- `replaceImage(c: Court, oldFile: string, newFile: string): Court` keeps the position.
- `removeImage(c: Court, file: string): Court`
- `reorderImages(c: Court, files: string[]): Court` requires `files` to be a permutation of the current images, and throws otherwise.
- Each of these sets `r2.complete=false`, recomputes `thumbnail`, and queues an R2 removal when the old file is in `r2.files`.
- `isPhotoFile(name: string): boolean`

- [ ] Write the tests:
  - `applyPatch` with `phone: ''` gives null.
  - `applyPatch` with `name: ''` throws.
  - `applyPatch` with `website: 'javascript:x'` gives null.
  - Removing the cover makes `thumbnail` the second image's src.
  - Removing the last image makes `thumbnail` null.
  - `replaceImage` on a file in `r2.files` keeps the index and puts `courts/<slug>/<old>` in `removed`.
  - `reorderImages` with a non-permutation throws.
  - `isPhotoFile('../x')` is false, `isPhotoFile('e9214216fa.webp')` is true, and `isPhotoFile('1.webp')` is true.
- [ ] Run the tests and watch them fail. Implement, then run them again and watch them pass.
- [ ] Commit with the message `feat: dev court edit helpers`.

### Task 2: Dev API plugin and job runner

**Files:** Create `scripts/lib/devJobs.ts`, `vite-plugin-dev-debug.ts`, `tests/devJobs.test.ts`. Modify `vite.config.ts`.

**Interfaces:**
- `devJobs.ts`:
  - `startJob(kind: 'scrape'|'upload'|'delete', args: string[]): Job` runs `bun scripts/<cli> ...args` with `cwd` set to the repo root.
  - `type Job = { id; kind; args; lines: string[]; status: 'running'|'done'|'failed'|'stopped'; startedAt }`
  - `getJob(id)`, `stopJob(id)`, `runningJob(kind)`
  - Lines are capped at 2000.
- **API routes** (JSON, and every slug is validated):
  - `GET /__debug/courts` returns `{ slug, name, city, province, images, complete, hasPhone, hasWebsite, hasHours }[]`.
  - `GET /__debug/courts/:slug` returns `Court`.
  - `PATCH /__debug/courts/:slug` takes a `CourtPatch` and returns `Court`.
  - `POST /__debug/courts/:slug/images` takes the raw image bytes and an `x-source` header, runs `toWebpUnder`, then `photoFileName` and `addImage`, and returns `Court`.
  - `PUT /__debug/courts/:slug/images/:file` takes raw bytes and runs `replaceImage`.
  - `DELETE /__debug/courts/:slug/images/:file`
  - `POST /__debug/courts/:slug/images/order` takes `{ files }`.
  - `POST /__debug/jobs` takes `{ kind, place?, in?, max?, images?, keepAll?, slugs?, localOnly? }` and returns a `Job`. It returns a 409 if a job of the same kind is already running.
  - `GET /__debug/jobs/:id/stream` is an SSE stream of `data: <line>` events and a final `event: end`.
  - `POST /__debug/jobs/:id/stop`
  - `GET /__debug/seo` is wired in Task 4.
- A photo file is deleted from disk only when no image entry refers to it any more. Edits are written atomically (tmp file, then rename).

- [ ] Write the tests for `devJobs`:
  - A job running `bun -e "console.log('hi')"` (exposed as `startProcess(cmd, args)`) collects `hi` and ends as `done`.
  - A second `startJob` of the same kind while the first is running throws a `JobBusyError`.
- [ ] Run the tests and watch them fail. Implement, then run them again and watch them pass.
- [ ] Verify with `bun run dev`, then `curl -s localhost:5173/__debug/courts | head -c 300`. Expected: JSON. Run `curl -s -o /dev/null -w '%{http_code}' -X PATCH localhost:5173/__debug/courts/..%2Fx`. Expected: 400.
- [ ] Commit with the message `feat: dev debug api`.

### Task 3: Debug pages

**Files:** Create `src/debug/DebugApp.tsx`, `src/debug/api.ts`, `src/debug/GmapPage.tsx`, `src/debug/ImagesPage.tsx`, `src/debug/CourtsPage.tsx`, `src/debug/SeoPage.tsx`, `src/debug/debug.css`. Modify `src/App.tsx`.

**Interfaces:**
- `App.tsx` defines `const DebugApp = import.meta.env.DEV ? lazy(() => import('./debug/DebugApp.tsx')) : null` and only adds the `/debug/*` route when `DebugApp` exists.
- `DebugApp` has tabs: Scrape (`/debug/gmap`), Images (`/debug/images`), Courts (`/debug/courts`), SEO (`/debug/seo`). It shows a banner: "Dev only — changes write to public/courts".
- **GmapPage:** inputs Place ("City, Province"), Search in (optional), Max courts (20), Max images (6), and Keep non-pickleball. Buttons "Scrape" and "Stop". A live log reads from the SSE stream. When the job finishes, it lists the new courts with "Open" and "Delete" actions, and shows the reminder "Upload photos to R2 before deploying".
- **ImagesPage:** the left side is a tree (Province → City → court) with search, and each court shows ✓ or ✗ for published. The right side is the editor:
  - The photo grid supports "Add photos" (file input, multiple files), dropping files onto the editor, and per photo: "Replace", "Delete", ←, →, and "Cover".
  - "Upload to R2" starts an upload job for that slug, and "Batch upload to R2" starts one for all pending courts. The upload log is shown inline.
- **CourtsPage:**
  - A table of courts with a filter "Pending only". Clicking a row opens an edit form (name, category, phone, website, address, city, province, and hours for each day). "Save" sends the PATCH.
  - "Delete" shows a confirm prompt in the page, not `window.confirm`, then starts a delete job.
- **SeoPage** is wired in Task 4.

- [ ] Verify with `bun run dev` in Playwright:
  - On `/debug/images`, adding a test PNG adds a photo and the court shows as pending.
  - "Cover" moves it first.
  - "Delete" removes it.
  - On `/debug/courts`, editing the phone and saving shows the new phone on `/courts/<slug>`.
  - There are no console errors.
  - Restore any court you changed afterwards (`git` doesn't track `public/courts`, so keep a copy first).
- [ ] Verify the build with `bun run build && ! grep -rl "__debug\|DebugApp" dist/`. Expected: no matches.
- [ ] Commit with the message `feat: debug pages`.

### Task 4: SEO audit

**Files:** Create `scripts/lib/seo-audit.ts`, `scripts/seo-audit.ts`, `tests/seo-audit.test.ts`. Modify `vite-plugin-dev-debug.ts`, `src/debug/SeoPage.tsx`, `package.json` (`"seo:audit": "bun scripts/seo-audit.ts"`).

**Interfaces:**
- `auditHtml(html: string, expectedCanonical: string): Issue[]` with `Issue = { level: 'error'|'warn'|'info'; code: string; msg: string }`. The codes, using the names from FILE_STRUCTURE.md §6:
  - **error:** `title` (missing), `desc` (missing), `canonical` (missing), `noindex`, `viewport`, `img-alt`, `jsonld-invalid`, `og-image-missing`, `og-image-abs` (not absolute).
  - **warn:** `title-long` (>65 chars), `title-short` (<25), `desc-long` (>160), `desc-short` (<70), `canonical-mismatch`, `og-url` (≠ canonical), `heading-skip`, `h1` (count ≠ 1).
  - **info:** `thin` (body text under 300 chars).
- `auditDist(dir = 'dist'): Array<{ path: string; url: string; issues: Issue[] }>` covers `index.html`, `courts/index.html` and `courts/*.html`.
- `GET /__debug/seo` returns `auditDist()`, or `{ error: 'run bun run build first' }` when there's no `dist`.
- `bun run seo:audit` prints a table and exits 1 if any error is found.

- [ ] Write the tests:
  - Use a page built by `courtPage(template, makeCourt())` with a full template. It has no `error` issues.
  - Removing the canonical gives `canonical`.
  - `<img src=x>` with no alt gives `img-alt`.
  - A 70-character title gives `title-long`.
  - Broken JSON-LD gives `jsonld-invalid`.
  - h1 followed by h3 gives `heading-skip`.
- [ ] Run the tests and watch them fail. Implement, then run them again and watch them pass.
- [ ] Wire SeoPage: a scope filter (all / home / list / court), counts per level, and an expandable list of issues for each page. Verify with `bun run build && bun run seo:audit`, and fix any real `error` found in the generated pages.
- [ ] Commit with the message `feat: seo audit`.

### Task 5: Docs

- [ ] Add a "Debug pages" section to `README.md`, covering the paths, what each one does, and that they're dev only.
- [ ] Commit with the message `docs: debug pages`.
