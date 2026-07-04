import { Readable } from 'node:stream';
import { parseSitemap, parseSitemapIndex } from 'sitemap';
import type { SitemapResult } from '@/lib/types';
import { readLimitedText, safeFetch } from '../../security';

const MAX_INDEX_FILES = 20;
const MAX_REPORTED_URLS = 5_000;

async function fetchXml(url: string, signal?: AbortSignal) {
  const response = await safeFetch(url, {}, { timeoutMs: 12_000, signal });
  const statusCode = response.status;
  const accessible = statusCode >= 200 && statusCode < 300;
  const xml = accessible ? await readLimitedText(response, 5_000_000) : '';
  if (!accessible) await response.body?.cancel();
  return { statusCode, accessible, xml };
}

export async function scanSitemap(
  baseUrl: string,
  references: string[],
  signal?: AbortSignal,
): Promise<SitemapResult> {
  const fallbackUrl = new URL('/sitemap.xml', baseUrl).toString();
  const candidates = [...new Set([...references, fallbackUrl])];
  let lastError: string | undefined;

  for (const url of candidates) {
    try {
      const { statusCode, accessible, xml } = await fetchXml(url, signal);
      if (!accessible) {
        lastError = `Sitemap returned HTTP ${statusCode}.`;
        continue;
      }

      const isIndex = /<\s*sitemapindex(?:\s|>)/i.test(xml);
      let urls: string[] = [];

      if (isIndex) {
        const indexItems = await parseSitemapIndex(Readable.from([xml]));
        const childResults = await Promise.all(
          indexItems.slice(0, MAX_INDEX_FILES).map(async (item) => {
            const child = await fetchXml(item.url, signal);
            if (!child.accessible) return [];
            const items = await parseSitemap(Readable.from([child.xml]));
            return items.map((entry) => entry.url);
          }),
        );
        urls = childResults.flat();
      } else {
        const items = await parseSitemap(Readable.from([xml]));
        urls = items.map((entry) => entry.url);
      }

      return {
        url,
        exists: true,
        accessible: true,
        statusCode,
        validXml: true,
        isIndex,
        urlCount: urls.length,
        urls: urls.slice(0, MAX_REPORTED_URLS),
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'Invalid sitemap XML';
    }
  }

  return {
    url: fallbackUrl,
    exists: false,
    accessible: false,
    statusCode: null,
    validXml: false,
    isIndex: false,
    urlCount: 0,
    urls: [],
    error: lastError,
  };
}

