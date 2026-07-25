import type {
  AccessibilityViolation,
  BrowserMessage,
  DiscoveredLink,
  FailedNetworkRequest,
  ImageResult,
  LayoutFinding,
} from '@/lib/types';
import AxeBuilder from '@axe-core/playwright';
import { load } from 'cheerio';
import { existsSync } from 'node:fs';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { isPublicWebUrl } from './security';
import type { PageSnapshot } from './types';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter((candidate): candidate is string => Boolean(candidate));

export function resolveChromePath(): string {
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }

  const bundled = chromium.executablePath();
  if (existsSync(bundled)) return bundled;
  throw new Error('Chromium is not installed. Run `npx playwright install chromium` or set CHROME_PATH.');
}

export async function launchScannerBrowser(emulateMobile: boolean): Promise<{
  browser: Browser;
  context: BrowserContext;
}> {
  const browser = await chromium.launch({
    executablePath: resolveChromePath(),
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  const context = await browser.newContext({
    viewport: emulateMobile ? { width: 390, height: 844 } : { width: 1365, height: 768 },
    deviceScaleFactor: emulateMobile ? 2 : 1,
    isMobile: emulateMobile,
    hasTouch: emulateMobile,
    userAgent: 'SiteWatch/2.0 (+website-health-checker)',
    ignoreHTTPSErrors: false,
  });

  await context.route('**/*', async (route) => {
    const requestUrl = route.request().url();
    if (!requestUrl.startsWith('http://') && !requestUrl.startsWith('https://')) {
      await route.continue();
      return;
    }

    if (await isPublicWebUrl(requestUrl)) await route.continue();
    else await route.abort('blockedbyclient');
  });

  return { browser, context };
}

function normalizedHostname(value: string): string {
  return new URL(value).hostname.toLowerCase().replace(/^www\./, '');
}

function extractLinks(html: string, pageUrl: string, siteHostname?: string): DiscoveredLink[] {
  const $ = load(html);
  const links = new Map<string, DiscoveredLink>();
  const internalHostname = siteHostname ?? normalizedHostname(pageUrl);

  $('a[href]').each((_, element) => {
    const href = $(element).attr('href')?.trim();
    if (!href || /^(#|mailto:|tel:|javascript:|data:)/i.test(href)) return;

    try {
      const url = new URL(href, pageUrl);
      if (!['http:', 'https:'].includes(url.protocol)) return;
      url.hash = '';
      const normalized = url.toString();
      links.set(normalized, {
        url: normalized,
        sourceUrl: pageUrl,
        internal: normalizedHostname(normalized) === internalHostname,
      });
    } catch {
      // Invalid href values are ignored; they cannot be requested reliably.
    }
  });

  return [...links.values()];
}

async function autoScroll(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.floor(window.innerHeight * 0.8));
    let previousHeight = -1;
    for (let i = 0; i < 50; i++) {
      window.scrollBy(0, step);
      await new Promise((resolve) => setTimeout(resolve, 150));
      const currentHeight = document.body.scrollHeight;
      if (window.scrollY + window.innerHeight >= currentHeight && currentHeight === previousHeight) break;
      previousHeight = currentHeight;
    }
    window.scrollTo(0, 0);
  });
}

async function extractImages(page: Page, pageUrl: string): Promise<ImageResult[]> {
  return page.locator('img').evaluateAll((elements, currentPageUrl) =>
    elements
      .map((element) => {
        const image = element as HTMLImageElement;
        return {
          pageUrl: currentPageUrl,
          url: image.currentSrc || image.src || image.getAttribute('src') || '',
          alt: image.hasAttribute('alt') ? image.getAttribute('alt') : null,
        };
      })
      .filter((image) => image.url), pageUrl);
}

async function runAccessibility(page: Page, pageUrl: string): Promise<AccessibilityViolation[]> {
  try {
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    return result.violations.flatMap((violation) => ({
      pageUrl,
      id: violation.id,
      impact: violation.impact ?? null,
      title: violation.help,
      helpUrl: violation.helpUrl,
      targets: violation.nodes.slice(0, 5).map((node) =>
        node.target.map((target) => typeof target === 'string' ? target : JSON.stringify(target)).join(' ')),
    }));
  } catch {
    return [];
  }
}

// Elements sharing the exact same class list were clearly meant to look the
// same — comparing THOSE (not arbitrary elements) keeps false positives low
// while still catching real bugs: a broken card in a grid, mismatched
// button spacing, or a flex/grid bug causing siblings to overlap.
async function extractLayoutFindings(page: Page, pageUrl: string): Promise<LayoutFinding[]> {
  try {
    const findings = await page.evaluate(() => {
      const SPACING_THRESHOLD_PX = 4;
      const OVERFLOW_THRESHOLD_PX = 4;
      const MIN_GROUP_SIZE = 3;
      const MAX_ELEMENTS = 3000;
      const MAX_OVERLAP_GROUP_SIZE = 40;
      const MAX_FINDINGS = 30;

      type RawFinding = {
        kind: 'padding' | 'margin' | 'overlap' | 'overflow';
        classSignature?: string;
        elementCount?: number;
        properties?: string[];
        deltaPx?: number;
      };
      const results: RawFinding[] = [];

      const docEl = document.documentElement;
      const overflowPx = docEl.scrollWidth - docEl.clientWidth;
      if (overflowPx > OVERFLOW_THRESHOLD_PX) {
        results.push({ kind: 'overflow', deltaPx: Math.round(overflowPx) });
      }

      const groups = new Map<string, Element[]>();
      const candidates = Array.from(document.querySelectorAll('[class]')).slice(0, MAX_ELEMENTS);
      for (const element of candidates) {
        const raw = typeof element.className === 'string' ? element.className : '';
        const tokens = raw.trim().split(/\s+/).filter(Boolean);
        if (tokens.length < 2) continue; // single-utility-class groups are too generic to mean "same component"
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue; // hidden/collapsed

        const signature = [...tokens].sort().join(' '); // order-independent — "btn primary" === "primary btn"
        const group = groups.get(signature);
        if (group) group.push(element);
        else groups.set(signature, [element]);
      }

      const PADDING_PROPS = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'] as const;
      const MARGIN_PROPS = ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'] as const;
      const toKebab = (prop: string) => prop.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

      for (const [signature, elements] of groups) {
        if (results.length >= MAX_FINDINGS) break;
        if (elements.length < MIN_GROUP_SIZE) continue;

        for (const [kind, props] of [['padding', PADDING_PROPS], ['margin', MARGIN_PROPS]] as const) {
          const varyingProps: string[] = [];
          let maxDelta = 0;
          for (const prop of props) {
            const values = elements.map((el) => parseFloat(getComputedStyle(el)[prop]) || 0);
            const delta = Math.max(...values) - Math.min(...values);
            if (delta > SPACING_THRESHOLD_PX) {
              varyingProps.push(toKebab(prop));
              maxDelta = Math.max(maxDelta, delta);
            }
          }
          if (varyingProps.length) {
            results.push({
              kind,
              classSignature: signature,
              elementCount: elements.length,
              properties: varyingProps,
              deltaPx: Math.round(maxDelta * 10) / 10,
            });
          }
        }

        if (elements.length <= MAX_OVERLAP_GROUP_SIZE) {
          let overlapped = false;
          for (let i = 0; i < elements.length && !overlapped; i += 1) {
            const a = elements[i].getBoundingClientRect();
            for (let j = i + 1; j < elements.length; j += 1) {
              const b = elements[j].getBoundingClientRect();
              const overlapW = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const overlapH = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (overlapW > SPACING_THRESHOLD_PX && overlapH > SPACING_THRESHOLD_PX) {
                overlapped = true;
                break;
              }
            }
          }
          if (overlapped) {
            results.push({ kind: 'overlap', classSignature: signature, elementCount: elements.length });
          }
        }
      }

      return results.slice(0, MAX_FINDINGS);
    });

    return findings.map((finding) => ({ ...finding, pageUrl }));
  } catch {
    return [];
  }
}

export async function scanBrowserPage(
  context: BrowserContext,
  requestedUrl: string,
  depth: number,
  siteHostname?: string,
): Promise<PageSnapshot> {
  const page = await context.newPage();
  const consoleErrors: BrowserMessage[] = [];
  const pageErrors: BrowserMessage[] = [];
  const failedNetworkRequests: FailedNetworkRequest[] = [];

  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const location = message.location();
    consoleErrors.push({
      pageUrl: page.url() || requestedUrl,
      message: message.text(),
      source: location.url || undefined,
    });
  });
  page.on('pageerror', (error) => {
    pageErrors.push({ pageUrl: page.url() || requestedUrl, message: error.message });
  });
  page.on('requestfailed', (request) => {
    const errorText = request.failure()?.errorText ?? 'Network request failed';
    if (errorText === 'net::ERR_ABORTED') return;
    failedNetworkRequests.push({
      pageUrl: page.url() || requestedUrl,
      url: request.url(),
      method: request.method(),
      error: errorText,
    });
  });

  const startedAt = Date.now();
  let statusCode: number | null = null;
  let navigationError: Error | null = null;

  try {
    const response = await page.goto(requestedUrl, { waitUntil: 'domcontentloaded', timeout: 25_000 });
    statusCode = response?.status() ?? null;
    await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);
    await autoScroll(page).catch(() => undefined);
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
  } catch (error) {
    navigationError = error as Error;
  }

  const pageUrl = page.url().startsWith('http') ? page.url() : requestedUrl;
  const html = await page.content().catch(() => '');
  const title = await page.title().catch(() => '');
  const images = await extractImages(page, pageUrl).catch(() => []);
  const accessibilityViolations = html ? await runAccessibility(page, pageUrl) : [];
  const layoutFindings = html ? await extractLayoutFindings(page, pageUrl) : [];
  await page.close();

  if (navigationError && !html) throw navigationError;

  return {
    requestedUrl,
    url: pageUrl,
    title,
    statusCode,
    loadTimeMs: Date.now() - startedAt,
    depth,
    html,
    links: extractLinks(html, pageUrl, siteHostname),
    images,
    consoleErrors,
    pageErrors,
    failedNetworkRequests,
    accessibilityViolations,
    layoutFindings,
  };
}
