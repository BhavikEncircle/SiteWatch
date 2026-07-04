import { load } from 'cheerio';
import type { SeoPageResult, SeoResult } from '@/lib/types';
import type { PageSnapshot } from '../../types';

export function analyzeSeo(snapshots: PageSnapshot[]): SeoResult {
  const pages: SeoPageResult[] = snapshots.map((snapshot) => {
    const $ = load(snapshot.html);
    const title = $('title').first().text().trim() || null;
    const metaDescription = $('meta[name="description" i]').attr('content')?.trim() || null;
    const h1Count = $('h1').filter((_, element) => $(element).text().trim().length > 0).length;
    const missingAltText = $('img').filter((_, element) => !$(element).is('[alt]')).length;
    const canonicalHref = $('link[rel~="canonical" i]').attr('href')?.trim();
    const canonical = canonicalHref ? new URL(canonicalHref, snapshot.url).toString() : null;
    const hasOpenGraph = $('meta[property^="og:" i][content]').filter((_, element) =>
      Boolean($(element).attr('content')?.trim())).length > 0;
    const issues: SeoPageResult['issues'] = [];

    if (!title) issues.push('missing-title');
    if (!metaDescription) issues.push('missing-meta-description');
    if (h1Count === 0) issues.push('missing-h1');
    if (missingAltText > 0) issues.push('missing-alt-text');
    if (!canonical) issues.push('missing-canonical');
    if (!hasOpenGraph) issues.push('missing-open-graph');

    return {
      url: snapshot.url,
      title,
      metaDescription,
      h1Count,
      missingAltText,
      canonical,
      hasOpenGraph,
      issues,
    };
  });

  return {
    pagesChecked: pages.length,
    pages,
    totals: {
      missingTitle: pages.filter((page) => page.issues.includes('missing-title')).length,
      missingMetaDescription: pages.filter((page) => page.issues.includes('missing-meta-description')).length,
      missingH1: pages.filter((page) => page.issues.includes('missing-h1')).length,
      missingAltText: pages.reduce((total, page) => total + page.missingAltText, 0),
      missingCanonical: pages.filter((page) => page.issues.includes('missing-canonical')).length,
      missingOpenGraph: pages.filter((page) => page.issues.includes('missing-open-graph')).length,
    },
  };
}

