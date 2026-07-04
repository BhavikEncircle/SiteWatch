import type { AssetsResult, BrokenLinksResult } from '@/lib/types';
import { launchScannerBrowser } from '../../browser';

export interface EvidenceTarget {
  kind: 'link' | 'image';
  /** Absolute URL of the broken destination (anchor href or image src). */
  url: string;
  /** Page the element appears on. */
  pageUrl: string;
}

export type EvidenceMap = Map<string, string>;

export function evidenceKey(kind: EvidenceTarget['kind'], url: string): string {
  return `${kind}:${url}`;
}

const MAX_PAGES = 3;
const MAX_SCREENSHOTS = 8;
const PAGE_TIMEOUT_MS = 20_000;
const PADDING_PX = 60;
const MIN_REGION = { width: 360, height: 200 };

export function collectEvidenceTargets(brokenLinks: BrokenLinksResult, assets: AssetsResult): EvidenceTarget[] {
  const targets: EvidenceTarget[] = [];
  for (const link of brokenLinks.brokenLinks) {
    if (link.sourceUrl) targets.push({ kind: 'link', url: link.url, pageUrl: link.sourceUrl });
  }
  for (const image of assets.missingImages) {
    if (image.url) targets.push({ kind: 'image', url: image.url, pageUrl: image.pageUrl });
  }
  return targets;
}

/**
 * Re-opens the pages that contain broken links / broken images, outlines the
 * offending element in red, and captures a small JPEG of the surrounding
 * region. Returns a map of evidenceKey -> data URL. Best-effort: any failure
 * (page gone, element not found, timeout) simply yields no screenshot for
 * that target — it must never break the scan.
 */
export async function captureVisualEvidence(
  targets: EvidenceTarget[],
  signal?: AbortSignal,
): Promise<EvidenceMap> {
  const evidence: EvidenceMap = new Map();
  if (!targets.length) return evidence;

  const byPage = new Map<string, EvidenceTarget[]>();
  for (const target of targets) {
    const list = byPage.get(target.pageUrl) ?? [];
    list.push(target);
    byPage.set(target.pageUrl, list);
  }
  const pages = [...byPage.entries()].slice(0, MAX_PAGES);

  const { browser, context } = await launchScannerBrowser(false);
  try {
    for (const [pageUrl, pageTargets] of pages) {
      if (signal?.aborted || evidence.size >= MAX_SCREENSHOTS) break;
      const page = await context.newPage();
      try {
        await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT_MS });
        await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);

        const marked = await page.evaluate((items: Array<{ id: number; kind: string; url: string }>) => {
          const found: number[] = [];
          for (const item of items) {
            let element: HTMLElement | undefined;
            if (item.kind === 'link') {
              element = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')]
                .find((anchor) => anchor.href === item.url);
            } else {
              element = [...document.querySelectorAll<HTMLImageElement>('img')]
                .find((img) => (img.currentSrc || img.src) === item.url);
            }
            if (!element) continue;
            element.setAttribute('data-sitewatch-evidence', String(item.id));
            element.style.outline = '3px solid #e11d48';
            element.style.outlineOffset = '2px';
            found.push(item.id);
          }
          return found;
        }, pageTargets.map((target, index) => ({ id: index, kind: target.kind, url: target.url })));

        for (const id of marked) {
          if (evidence.size >= MAX_SCREENSHOTS) break;
          const target = pageTargets[id];
          const box = await page.evaluate((markerId: string) => {
            const element = document.querySelector(`[data-sitewatch-evidence="${markerId}"]`);
            if (!element) return null;
            element.scrollIntoView({ block: 'center' });
            const rect = element.getBoundingClientRect();
            return {
              x: rect.x + window.scrollX,
              y: rect.y + window.scrollY,
              width: rect.width,
              height: rect.height,
            };
          }, String(id));
          if (!box || box.width === 0 || box.height === 0) continue;

          const clip = {
            x: Math.max(0, box.x - PADDING_PX),
            y: Math.max(0, box.y - PADDING_PX),
            width: Math.max(MIN_REGION.width, box.width + PADDING_PX * 2),
            height: Math.max(MIN_REGION.height, box.height + PADDING_PX * 2),
          };
          const buffer = await page
            .screenshot({ clip, type: 'jpeg', quality: 60, timeout: 5_000 })
            .catch(() => null);
          if (buffer) {
            evidence.set(evidenceKey(target.kind, target.url), `data:image/jpeg;base64,${buffer.toString('base64')}`);
          }
        }
      } catch {
        // Page failed to reload for evidence — skip it.
      } finally {
        await page.close().catch(() => undefined);
      }
    }
  } finally {
    await context.close().catch(() => undefined);
    await browser.close().catch(() => undefined);
  }

  return evidence;
}
