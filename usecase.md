# SiteWatch — Use Case & Mechanism

## What this project is

SiteWatch is a website health-checker web app. User paste any public URL, app
crawl site, run deterministic technical scans (performance, SEO, accessibility,
broken links, console errors, images, robots/sitemap), then turn raw findings
into human-readable report: what's wrong, why matter, how fix, how long take,
how much improve.

Not a Lighthouse dashboard clone — goal is "AI QA Engineer" experience. Scan
data always come from real deterministic tools, never invented. AI layer
(future/optional) only summarizes and explains — never scans itself.

## Who it's for

- Developers wanting fast pre-launch/production QA pass on a site.
- Non-technical stakeholders (PM, client) who need plain-English explanation
  of technical debt, not raw Lighthouse audit IDs.

## High-level flow

```
User enters URL (app/page.tsx)
   → redirect to /scan?url=...
   → app/scan/page.tsx opens SSE stream to POST /api/scan
   → scanner/index.ts: scanWebsite() runs pipeline, streams stage progress
   → on complete: ScanReport saved to browser IndexedDB (lib/db.ts)
   → redirect to /report/[id] → ReportClient renders stored report
```

No backend database, no auth (MVP). Reports persist client-side only
(IndexedDB, `sitepulse` DB, `reports` store). Refreshing/clearing browser data
loses history — by design for MVP.

## Scan pipeline mechanism (`scanner/index.ts` → `scanWebsite`)

Stages, in order, each emits progress event over SSE (`ScanStageId`):

1. **init** — validate URL. `scanner/security.ts` blocks non-HTTP(S),
   credentials-in-URL, and any hostname resolving to private/loopback/
   link-local IP (SSRF guard, `assertPublicWebUrl`). DNS resolution cached.
2. **crawl** — `scanner/crawler` launches headless Playwright browser
   (`scanner/browser.ts`), BFS-crawls internal links up to `maxPages` (1-50,
   default 10) and `scanDepth` (0-5, default 2). Each page visit produces a
   `PageSnapshot`: HTML, links, images, console/page errors, failed network
   requests, axe-core violations — collected once per page, reused by every
   downstream module (no duplicate rendering).
3. **console** — aggregate console errors, page errors, failed requests, and
   broken/missing images from snapshots (`modules/console-errors`,
   `modules/images`).
4. **accessibility** — aggregate axe-core violations already captured during
   crawl (`modules/accessibility`).
5. **metadata** — parse SEO signals per page (title, meta description, H1,
   canonical, Open Graph, alt text) via Cheerio (`modules/seo`); fetch and
   validate `robots.txt` (`modules/robots`) and `sitemap.xml`
   (`modules/sitemap`), following sitemap index refs.
6. **links** — check every discovered link's status (ok/broken/redirect/
   failed) via `safeFetch` (`modules/broken-links`), same SSRF guard applied
   per-request, redirect-following capped, response size capped 2MB.
7. **lighthouse** — run Google Lighthouse against entry page for desktop and
   mobile viewports (parallel with links stage) — performance, SEO,
   accessibility, best-practices scores + Core Web Vitals metrics
   (`modules/lighthouse`).
8. **report** — merge all module outputs into one `ScanReport`:
   - Every Lighthouse failing audit, SEO gap, broken link, missing image,
     console error, and axe violation becomes an `Issue` with severity
     (critical/warning/passed), category, plain-language title/description,
     `whyThisMatters`, `whoIsAffected`, `howToFix`, `estimatedEffort`,
     `difficulty`, `expectedImprovement` — a lookup table
     (`known` audits in `scanner/index.ts`) rewrites common Lighthouse IDs
     (e.g. `landmark-one-main`, `color-contrast`, `unused-javascript`) into
     plain English instead of showing raw Lighthouse text.
   - Issues sorted critical → warning → passed.
   - Top actionable issues deduped into `Recommendation[]` (max 6, priority
     ordered).
   - `aiSummary` text (currently template-generated, not LLM-generated yet)
     built from counts.
   - Overall score = average of desktop+mobile category scores.

Everything is deterministic/rule-based today — `PLAN.md` reserves the "AI"
layer (Gemini/OpenAI/Anthropic) strictly for turning this structured data into
narrative summaries/prioritization later; AI must never perform the scan
itself.

## Why streaming (SSE)

Full scan can take significant time (site crawl + Lighthouse x2 + link
checks). `/api/scan` (`app/api/scan/route.ts`) detects
`Accept: text/event-stream` and streams `ScanProgressEvent`s
(`stage`/`complete`/`error`) so UI can show live per-stage progress instead of
blocking on one long request. Non-SSE POST still supported (plain JSON
response) for programmatic use.

## Security model

- SSRF protection: any URL (initial target, redirects, links, robots/sitemap
  fetches) re-validated to resolve to public IP before fetch.
- Fetches capped: 10s timeout, 5 redirects, 2MB response body.
- Scan bounds capped server-side regardless of client input: `maxPages` ≤ 50,
  `scanDepth` ≤ 5.

## Storage & settings

- `lib/db.ts` — thin IndexedDB wrapper: save/get/list/delete `ScanReport`.
  3s timeout guard so a blocked DB never hangs UI.
- `app/settings/page.tsx` + `AppSettings` (`lib/types.ts`) — user-configurable
  AI provider/key (unused by scan logic yet), scan depth, viewport emulation,
  max pages, export format. Stored client-side; not yet enforced everywhere.

## Current state vs. target (see `PLAN.md`)

- Scanner pipeline (Phases 1-3) largely real; UI was originally built against
  mock data and is being migrated to consume only real scan results — no
  mock/demo data should ship.
- AI reporting (Phase 4+) and visual evidence capture (Phase 5, e.g.
  screenshots, contrast previews) are aspirational — `Issue.visualEvidence`
  type exists but is only sparsely populated with element selectors, not
  captured screenshots yet.
- Non-goals for MVP: auth, cloud DB, teams, scheduled scans, PDF export,
  billing.
