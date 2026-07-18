import type { CrawlerResult, DiscoveredLink } from '@/lib/types';
import { launchScannerBrowser, scanBrowserPage } from '../browser';
import type { PageSnapshot, ScannerOptions } from '../types';

interface CrawlOutput {
  result: CrawlerResult;
  snapshots: PageSnapshot[];
}

function normalizedHostname(value: string): string {
  return new URL(value).hostname.toLowerCase().replace(/^www\./, '');
}

function normalizeCrawlUrl(value: string): string {
  const url = new URL(value);
  url.hash = '';
  if (url.pathname !== '/') url.pathname = url.pathname.replace(/\/$/, '');
  return url.toString();
}

// Scanning a page (navigation + axe-core accessibility pass) is the slowest
// step per page, so a handful of pages are crawled concurrently in the same
// browser context instead of one at a time. Kept modest so we don't hammer
// the target site with a burst of simultaneous requests.
const CRAWL_CONCURRENCY = 3;

export async function crawlWebsite(startUrl: string, options: ScannerOptions): Promise<CrawlOutput> {
  const { browser, context } = await launchScannerBrowser(options.emulateMobile);
  const queue: Array<{ url: string; depth: number }> = [{ url: normalizeCrawlUrl(startUrl), depth: 0 }];
  const visited = new Set<string>();
  const snapshots: PageSnapshot[] = [];
  const discoveredLinks = new Map<string, DiscoveredLink>();
  let siteHostname: string | undefined;
  let inFlight = 0;

  const enqueueLinks = (links: DiscoveredLink[], depth: number) => {
    for (const link of links) {
      if (!discoveredLinks.has(link.url)) discoveredLinks.set(link.url, link);
      if (!link.internal || depth >= options.scanDepth) continue;
      const crawlUrl = normalizeCrawlUrl(link.url);
      if (!visited.has(crawlUrl) && !queue.some((entry) => entry.url === crawlUrl)) {
        queue.push({ url: crawlUrl, depth: depth + 1 });
      }
    }
  };

  // Worker-pool BFS: each worker pulls the next queued URL and scans it, so
  // pages that only become known once an earlier page is scanned (deeper
  // links) still get picked up. A worker only gives up once the queue is
  // empty AND no other worker is still in flight to refill it.
  const worker = async () => {
    while (snapshots.length < options.maxPages) {
      if (options.signal?.aborted) throw new DOMException('Scan cancelled.', 'AbortError');
      const next = queue.shift();
      if (!next) {
        if (inFlight === 0) return;
        await new Promise((resolve) => setTimeout(resolve, 30));
        continue;
      }
      if (visited.has(next.url)) continue;
      visited.add(next.url);

      inFlight++;
      try {
        const snapshot = await scanBrowserPage(context, next.url, next.depth, siteHostname);
        if (!siteHostname) siteHostname = normalizedHostname(snapshot.url);
        if (snapshots.length < options.maxPages) {
          snapshots.push(snapshot);
          enqueueLinks(snapshot.links, next.depth);
        }
        options.onProgress?.(
          'crawl',
          'active',
          `Crawled ${snapshots.length} page${snapshots.length === 1 ? '' : 's'}; ${queue.length} queued.`,
        );
      } finally {
        inFlight--;
      }
    }
  };

  try {
    const workerCount = Math.max(1, Math.min(CRAWL_CONCURRENCY, options.maxPages));
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  } finally {
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }

  if (snapshots.length === 0) throw new Error('The website could not be loaded.');
  const links = [...discoveredLinks.values()];

  return {
    snapshots,
    result: {
      startUrl,
      finalUrl: snapshots[0].url,
      pagesCrawled: snapshots.length,
      internalLinks: links.filter((link) => link.internal).length,
      externalLinks: links.filter((link) => !link.internal).length,
      pages: snapshots.map(({ url, title, statusCode, loadTimeMs, depth }) => ({
        url,
        title,
        statusCode,
        loadTimeMs,
        depth,
      })),
      links,
    },
  };
}

