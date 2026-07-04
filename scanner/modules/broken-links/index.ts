import type { BrokenLinksResult, DiscoveredLink, LinkCheckResult } from '@/lib/types';
import { assertPublicWebUrl, safeFetch } from '../../security';

const CONCURRENCY = 8;

async function checkLink(link: DiscoveredLink, signal?: AbortSignal): Promise<LinkCheckResult> {
  try {
    await assertPublicWebUrl(link.url);
    let response = await safeFetch(link.url, { method: 'HEAD' }, { timeoutMs: 10_000, maxRedirects: 0, signal });

    if (response.status === 403 || response.status === 405 || response.status === 501) {
      await response.body?.cancel();
      response = await safeFetch(
        link.url,
        { method: 'GET', headers: { range: 'bytes=0-0' } },
        { timeoutMs: 10_000, maxRedirects: 0, signal },
      );
    }

    const statusCode = response.status;
    const location = response.headers.get('location');
    await response.body?.cancel();

    if (statusCode >= 300 && statusCode < 400) {
      return {
        url: link.url,
        sourceUrl: link.sourceUrl,
        statusCode,
        kind: 'redirect',
        redirectUrl: location ? new URL(location, link.url).toString() : undefined,
      };
    }
    if (statusCode >= 400) return { url: link.url, sourceUrl: link.sourceUrl, statusCode, kind: 'broken' };
    return { url: link.url, sourceUrl: link.sourceUrl, statusCode, kind: 'ok' };
  } catch (error) {
    return {
      url: link.url,
      sourceUrl: link.sourceUrl,
      statusCode: null,
      kind: 'failed',
      error: error instanceof Error ? error.message : 'Request failed',
    };
  }
}

export async function checkBrokenLinks(
  links: DiscoveredLink[],
  signal?: AbortSignal,
  onChecked?: (checked: number, total: number) => void,
): Promise<BrokenLinksResult> {
  const uniqueLinks = [...new Map(links.map((link) => [link.url, link])).values()];
  const results: LinkCheckResult[] = new Array(uniqueLinks.length);
  let cursor = 0;
  let checked = 0;

  async function worker() {
    while (cursor < uniqueLinks.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await checkLink(uniqueLinks[index], signal);
      checked += 1;
      onChecked?.(checked, uniqueLinks.length);
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, uniqueLinks.length) }, () => worker()));

  return {
    checked: results.length,
    brokenLinks: results.filter((result) => result.kind === 'broken'),
    redirects: results.filter((result) => result.kind === 'redirect'),
    failedUrls: results.filter((result) => result.kind === 'failed'),
    results,
  };
}
