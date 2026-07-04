import lighthouse from 'lighthouse';
import { launch } from 'chrome-launcher';
import type { LighthouseAudit, LighthouseResult, Viewport } from '@/lib/types';
import { resolveChromePath } from '../../browser';

const CATEGORY_MAP: Record<string, LighthouseAudit['category']> = {
  performance: 'performance',
  seo: 'seo',
  accessibility: 'accessibility',
  'best-practices': 'best-practices',
};

// Lighthouse's defaultSettings throttle every run as mobile-slow-4G regardless
// of formFactor. Without this override, "desktop" runs still simulate a 4x
// CPU slowdown and ~1.6Mbps network, tanking desktop performance scores.
// Mirrors lighthouse/core/config/desktop-config.js.
const DESKTOP_THROTTLING = {
  rttMs: 40,
  throughputKbps: 10 * 1024,
  cpuSlowdownMultiplier: 1,
  requestLatencyMs: 0,
  downloadThroughputKbps: 0,
  uploadThroughputKbps: 0,
};
const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';

function score(value: number | null | undefined): number | null {
  return typeof value === 'number' ? Math.round(value * 100) : null;
}

function metric(audit: { numericValue?: number } | undefined): number | null {
  return typeof audit?.numericValue === 'number' ? Math.round(audit.numericValue * 100) / 100 : null;
}

function emptyLighthouseResult(url: string, viewport: Viewport, error?: string): LighthouseResult {
  return {
    available: false,
    viewport,
    url,
    scores: { performance: null, seo: null, accessibility: null, bestPractices: null },
    metrics: {
      firstContentfulPaintMs: null,
      largestContentfulPaintMs: null,
      speedIndexMs: null,
      totalBlockingTimeMs: null,
      cumulativeLayoutShift: null,
    },
    audits: [],
    error,
  };
}

export function skippedLighthouseResult(url: string, viewport: Viewport): LighthouseResult {
  return emptyLighthouseResult(url, viewport, `${viewport} Lighthouse scan was not requested.`);
}

export async function runLighthouse(url: string, viewport: Viewport): Promise<LighthouseResult> {
  let chrome: Awaited<ReturnType<typeof launch>> | undefined;
  const emulateMobile = viewport === 'mobile';

  try {
    chrome = await launch({
      chromePath: resolveChromePath(),
      chromeFlags: [
        '--headless=new',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
      ],
    });

    const run = await lighthouse(url, {
      port: chrome.port,
      output: 'json',
      logLevel: 'silent',
      onlyCategories: ['performance', 'seo', 'accessibility', 'best-practices'],
      formFactor: emulateMobile ? 'mobile' : 'desktop',
      screenEmulation: emulateMobile
        ? { mobile: true, width: 390, height: 844, deviceScaleFactor: 2, disabled: false }
        : { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false },
      throttlingMethod: 'simulate',
      throttling: emulateMobile ? undefined : DESKTOP_THROTTLING,
      emulatedUserAgent: emulateMobile ? undefined : DESKTOP_USER_AGENT,
      maxWaitForLoad: 35_000,
      maxWaitForFcp: 20_000,
      disableFullPageScreenshot: true,
    });

    if (!run) throw new Error('Lighthouse returned no result.');
    const { lhr } = run;
    const auditCategories = new Map<string, LighthouseAudit['category']>();

    for (const [categoryId, category] of Object.entries(lhr.categories)) {
      const mapped = CATEGORY_MAP[categoryId];
      if (!mapped) continue;
      for (const reference of category.auditRefs) {
        if (!auditCategories.has(reference.id)) auditCategories.set(reference.id, mapped);
      }
    }

    const audits: LighthouseAudit[] = Object.entries(lhr.audits)
      .flatMap(([id, audit]) => {
        const category = auditCategories.get(id);
        const ignoredModes = ['notApplicable', 'informative', 'manual'];
        if (!category || audit.score === null || audit.score >= 0.9 || ignoredModes.includes(audit.scoreDisplayMode)) {
          return [];
        }
        return [{
          id,
          category,
          title: audit.title,
          description: audit.description,
          score: score(audit.score),
          displayValue: audit.displayValue,
        }];
      })
      .sort((a, b) => (a.score ?? 100) - (b.score ?? 100))
      .slice(0, 30);

    return {
      available: true,
      viewport,
      url: lhr.finalDisplayedUrl || lhr.finalUrl || url,
      scores: {
        performance: score(lhr.categories.performance?.score),
        seo: score(lhr.categories.seo?.score),
        accessibility: score(lhr.categories.accessibility?.score),
        bestPractices: score(lhr.categories['best-practices']?.score),
      },
      metrics: {
        firstContentfulPaintMs: metric(lhr.audits['first-contentful-paint']),
        largestContentfulPaintMs: metric(lhr.audits['largest-contentful-paint']),
        speedIndexMs: metric(lhr.audits['speed-index']),
        totalBlockingTimeMs: metric(lhr.audits['total-blocking-time']),
        cumulativeLayoutShift: metric(lhr.audits['cumulative-layout-shift']),
      },
      audits,
    };
  } catch (error) {
    return emptyLighthouseResult(url, viewport, error instanceof Error ? error.message : 'Lighthouse failed');
  } finally {
    try {
      chrome?.kill();
    } catch {
      // Chrome may already have exited after a failed Lighthouse run.
    }
  }
}
