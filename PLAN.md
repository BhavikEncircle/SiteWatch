# SiteWatch Roadmap

> Version: MVP v1
> Status: In Development
> Project Type: AI-powered Website Health Checker

---

# Project Vision

SiteWatch is **not** another Lighthouse dashboard.

The goal is to build an **AI QA Engineer** that scans websites using deterministic scanners and transforms technical findings into simple, actionable reports that both developers and non-technical users can understand.

The product should answer:

- What's wrong?
- Why does it matter?
- Where is the issue?
- How do I fix it?
- How long will it take?
- How much will it improve my website?

---

# Current State

## Completed

- Next.js application
- Dashboard UI
- Report layout
- Sidebar
- Charts
- Overview page
- Score cards
- Scan flow UI
- Lighthouse integration
- Static/demo data partially replaced

## Current Problem

Although the UI is complete, the application still behaves like a Lighthouse viewer.

Many values are still:

- Hardcoded
- Placeholder
- Mock
- Demo

Some Lighthouse messages are displayed directly without explanation.

Example:

❌ Document does not have a main landmark.

Instead of explaining the issue in plain English.

---

# Core Principles

## Rule 1

Never redesign the UI unless explicitly requested.

Improve functionality instead.

---

## Rule 2

AI should NEVER scan websites.

AI is only responsible for:

- Summaries
- Recommendations
- Prioritization
- Human-readable explanations

---

## Rule 3

Website analysis must always come from deterministic scanners.

Examples:

- Lighthouse
- Playwright
- axe-core
- robots-parser
- sitemap parser
- Cheerio

---

## Rule 4

No mock data should exist in production.

Every displayed value must come from real scan results.

---

## Rule 5

The project must remain modular.

Never create one massive scanner.

Instead create independent modules.

scanner/

- crawler/
- lighthouse/
- seo/
- accessibility/
- broken-links/
- console-errors/
- assets/
- robots/
- sitemap/
- analytics/

---

# Tech Stack

## Frontend

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS v4
- shadcn/ui
- TanStack Query
- Recharts

---

## Scanner

- Playwright
- Lighthouse
- axe-core
- Cheerio
- robots-parser
- sitemap parser

---

## AI

- Gemini
- OpenAI
- Anthropic (optional)

AI should process scanner results.

Never replace scanner logic.

---

## Storage

Current MVP

- IndexedDB

Future

- Cloud storage
- Authentication
- Database

Not required for MVP.

---

# Development Phases

---

# Phase 1

## UI Foundation

Status

Completed

Goals

- Build dashboard
- Build report page
- Build charts
- Build sidebar
- Build overview

Testing

- UI responsive
- Navigation working
- Components reusable

---

# Phase 2

## Scanner Integration

Status

In Progress

Goals

Replace every static value with real data.

Modules

- Lighthouse
- Playwright
- Basic crawler

Testing

Performance

Should match Lighthouse.

Accessibility

Should match Lighthouse.

Console Errors

Should match browser console.

Broken Images

Should detect actual missing assets.

Pages Crawled

Should return actual number.

---

# Phase 3

## Scanner Expansion

Goals

Implement

- Broken Links
- Redirect detection
- SEO Scanner
- Robots.txt
- Sitemap.xml
- Analytics detection
- Cookie detection

Testing

Broken links

Verify against manual browser testing.

SEO

Compare with Lighthouse + browser inspection.

Robots

Validate robots.txt.

Sitemap

Validate sitemap.xml.

---

# Phase 4

## AI Reporting

Goals

Convert technical scanner results into readable reports.

Current

Reduce unused JavaScript.

Target

Your homepage downloads more JavaScript than visitors use.

Approximately 280 KB is never executed.

Recommended Fix

- Lazy load components
- Split bundles
- Remove unused libraries

Estimated Improvement

0.8–1.2 seconds.

Testing

Reports must be understandable by non-technical users.

Recommendations should be practical.

Avoid generic documentation links.

---

# Phase 5

## Visual Evidence

Goals

Show visual proof.

Examples

- Missing image preview
- Accessibility highlight
- Color contrast preview
- Screenshot annotations
- Layout issue highlight

Testing

Every issue should include evidence whenever possible.

---

# Phase 6

## AI QA Engineer

Goals

Generate

Executive Summary

Deployment Readiness

Priority List

Estimated Fix Time

Issue Difficulty

Expected Improvement

Testing

Reports should answer

- What is wrong?
- Why?
- How to fix?
- Expected impact?

without requiring external documentation.

---

# Future Phases

Not part of MVP.

- Authentication
- Team collaboration
- Scheduled scans
- Cloud sync
- PDF reports
- Figma comparison
- Visual regression
- Chrome Extension
- CI/CD integration
- GitHub PR comments

---

# Project Structure

scanner/

crawler/

modules/

- lighthouse/
- seo/
- accessibility/
- console/
- links/
- images/
- robots/
- sitemap/
- analytics/

services/

ai/

types/

utils/

---

# Definition of Done

A feature is considered complete only if:

✓ No mock data remains

✓ Uses real scanner data

✓ TypeScript types are complete

✓ Error handling exists

✓ Loading states exist

✓ Empty states exist

✓ Tested against multiple websites

✓ Responsive

✓ Accessible

✓ Clean code

✓ No duplicated logic

---

# Testing Checklist

## Lighthouse

- Compare scores with Chrome Lighthouse
- Verify desktop
- Verify mobile

---

## Playwright

- Detect console errors
- Detect failed requests
- Detect broken images

---

## Broken Links

Test

- 200
- 301
- 302
- 404
- 500

---

## SEO

Verify

- Title
- Meta Description
- Canonical
- H1
- Open Graph
- Alt Text

---

## Accessibility

Compare against axe-core.

---

## AI

Verify

Readable language

Actionable fixes

No copied Lighthouse text

No generic documentation links

Explain

- Why
- Impact
- Fix
- Effort

---

# Coding Standards

- Strict TypeScript
- Modular architecture
- No hardcoded values
- Reusable components
- Small functions
- Clear folder structure
- No duplicated scanner logic

---

# Non-Goals (MVP)

Do NOT implement:

- Authentication
- Firestore
- Cloud Storage
- Database
- Billing
- Teams
- Notifications
- Screenshot storage
- Scheduled scans

Focus only on building the best website scanner possible.

---

# Long-Term Vision

SiteWatch should become an AI-powered Website QA Engineer rather than another website auditing tool.

The final experience should help both developers and non-technical users understand website issues, prioritize fixes, and confidently prepare websites for production.
