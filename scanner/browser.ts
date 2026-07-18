import type {
  AccessibilityViolation,
  BrowserMessage,
  DiscoveredLink,
  FailedNetworkRequest,
  ImageResult,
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
  };
}
