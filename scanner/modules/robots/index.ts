import robotsParser from 'robots-parser';
import type { RobotsResult } from '@/lib/types';
import { readLimitedText, safeFetch } from '../../security';

export async function scanRobots(baseUrl: string, signal?: AbortSignal): Promise<RobotsResult> {
  const url = new URL('/robots.txt', baseUrl).toString();

  try {
    const response = await safeFetch(url, {}, { timeoutMs: 10_000, signal });
    const statusCode = response.status;
    const accessible = statusCode >= 200 && statusCode < 300;
    const exists = statusCode !== 404 && statusCode !== 410;
    const content = accessible ? await readLimitedText(response, 500_000) : '';
    if (!accessible) await response.body?.cancel();
    const parser = robotsParser(url, content);

    return {
      url,
      exists,
      accessible,
      statusCode,
      sitemapReferences: accessible ? parser.getSitemaps() : [],
    };
  } catch (error) {
    return {
      url,
      exists: false,
      accessible: false,
      statusCode: null,
      sitemapReferences: [],
      error: error instanceof Error ? error.message : 'robots.txt request failed',
    };
  }
}

