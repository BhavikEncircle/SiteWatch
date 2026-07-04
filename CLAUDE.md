@AGENTS.md

# Project Status (SiteWatch, formerly SitePulse)

Rebrand SitePulse → SiteWatch in progress: nav logo, page title, hero copy,
user-agent strings, npm package name done. IndexedDB (`sitewatch` db, was
`sitepulse`) and localStorage (`sitewatch_settings`, was `sitepulse_settings`)
migrate old data automatically on first load — see `lib/db.ts` /
`lib/settings.ts`. Legacy name only remains in migration constants — don't
"clean up" those, they are load-bearing.

Scanner pipeline (crawl → lighthouse → seo → accessibility → links → console
→ report) is real and wired end-to-end, no mock/placeholder data left in the
report path. See `usecase.md` for full mechanism writeup.

## Dev server

`npm run dev` runs `next dev -p 3002` — always binds 3002 (was drifting to
3000/3001 depending on what else was running). `next.config.ts`
`allowedDevOrigins` already expects 3002.

Playwright's Chromium is installed (`npx playwright install chromium` done).
System Google Chrome present for Lighthouse (chrome-launcher). Real scan
verified working end-to-end against a live site on 3002.

## To finish the MVP fast, in priority order

1. ~~Install Playwright's browser, verify one real scan end-to-end.~~ DONE —
   verified working on port 3002.
2. ~~Export button is dead.~~ DONE — `app/report/[id]/ReportClient.tsx`
   Export button opens a dropdown (PDF/Word/RTF/JSON), preferred format
   from Settings shown first. Direct file download per format, no print
   dialog. PDF is a real designed document — `lib/pdf/ReportDocument.tsx`
   (`@react-pdf/renderer`) renders score rings, category score bars, and
   color-coded issue cards, not just text. Word is an HTML-in-`.doc` file
   (Word opens it natively, no extra dep), RTF hand-built, JSON as before.
   All respect `includeAiInExport`.
3. ~~AI Provider / API key settings fully disconnected from the scanner.~~
   DONE for now — `app/settings/page.tsx` AI Provider section is badged
   "Coming soon" and disabled; `ScanReport.aiSummary` stays a rule-based
   template, not an LLM call, until Phase 4/6 AI Reporting is scoped in.
4. **Manual QA pass** per `PLAN.md` Testing Checklist — compare scores
   against Chrome Lighthouse directly on 2-3 real sites (desktop + mobile),
   verify broken-link/SEO/accessibility findings against manual inspection.
5. Stray `.DS_Store` files exist under several tracked dirs (repo root,
   `app/`, `app/api/`, `app/report/`, `scanner/`, `scanner/modules/`) — add
   `.DS_Store` to `.gitignore` and remove them so they don't get committed.

Non-goals for MVP (per `PLAN.md`, don't scope-creep into these): auth, cloud
DB, teams, scheduled scans, screenshot storage, billing, PDF-specific
polish beyond a basic export.
