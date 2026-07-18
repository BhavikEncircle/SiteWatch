import type {
  AccessibilityResult,
  AppSettings,
  AssetsResult,
  BrokenLinksResult,
  CategoryScores,
  ConsoleScanResult,
  Issue,
  LighthouseResult,
  LighthouseResultSet,
  Recommendation,
  RobotsResult,
  ScanApiResponse,
  ScanReport,
  SeoResult,
  Severity,
  SitemapResult,
  Viewport,
} from '@/lib/types';
import { generateId } from '@/lib/utils';
import { getAiProvider } from '@/lib/ai';
import { assertPublicWebUrl } from './security';
import { crawlWebsite } from './crawler';
import { checkBrokenLinks } from './modules/broken-links';
import { analyzeConsoleErrors } from './modules/console-errors';
import { checkImages } from './modules/images';
import { analyzeAccessibility } from './modules/accessibility';
import { analyzeSeo } from './modules/seo';
import { scanRobots } from './modules/robots';
import { scanSitemap } from './modules/sitemap';
import { runLighthouse, skippedLighthouseResult } from './modules/lighthouse';
import { captureVisualEvidence, collectEvidenceTargets, evidenceKey } from './modules/evidence';
import type { ScannerOptions } from './types';

export interface RunScanOptions extends Partial<Omit<ScannerOptions, 'onProgress'>> {
  onProgress?: ScannerOptions['onProgress'];
}

// Status codes commonly returned by bot-protection/WAF challenge pages
// (Cloudflare, Vercel Security Checkpoint, etc.) when they block or
// interstitial-challenge an automated browser instead of serving the page.
const BOT_PROTECTION_STATUS_CODES = new Set([401, 403, 429, 503]);

function pageLabel(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}` || '/';
  } catch {
    return url;
  }
}

function viewportLabel(viewport: Viewport): string {
  return viewport === 'desktop' ? 'Desktop' : 'Mobile';
}

function viewportsLabel(viewports: Viewport[]): string {
  return viewports.length > 1 ? 'Desktop & mobile' : viewportLabel(viewports[0]);
}

function categoryLabel(category: Issue['category']): string {
  const labels: Record<Issue['category'], string> = {
    seo: 'SEO',
    performance: 'performance',
    accessibility: 'accessibility',
    'best-practices': 'best practices',
    links: 'links',
    images: 'images',
    console: 'browser console',
  };
  return labels[category];
}

function defaultWhy(category: Issue['category']): string {
  const reasons: Record<Issue['category'], string> = {
    seo: 'Search engines and social previews need clear metadata to understand and present the page correctly.',
    performance: 'Slow or heavy pages make visitors wait longer before they can read or interact with the site.',
    accessibility: 'Accessibility defects can block people using assistive technologies from navigating or understanding the page.',
    'best-practices': 'Browser and platform best practices reduce security, reliability, and compatibility risks.',
    links: 'Broken or indirect links interrupt user journeys and can prevent crawlers from reaching important pages.',
    images: 'Image problems create missing visual content, confusing placeholders, or inaccessible media.',
    console: 'Runtime errors and failed requests can break user interactions even when the page initially appears loaded.',
  };
  return reasons[category];
}

function defaultAudience(category: Issue['category']): string {
  const audiences: Record<Issue['category'], string> = {
    seo: 'Search visitors, social sharing previews, and content teams.',
    performance: 'Mobile users, users on slower networks, and anyone trying to interact quickly.',
    accessibility: 'Screen reader users, keyboard users, and people relying on assistive technologies.',
    'best-practices': 'All users, especially those on stricter browsers or security-sensitive networks.',
    links: 'Visitors following navigation paths and crawlers discovering site content.',
    images: 'Sighted users expecting visual context and assistive technology users needing alternatives.',
    console: 'Users interacting with affected features and developers maintaining the page.',
  };
  return audiences[category];
}

function defaultEffort(severity: Severity): string {
  if (severity === 'critical') return '15–45 minutes';
  if (severity === 'warning') return '5–20 minutes';
  return 'No action needed';
}

function defaultDifficulty(severity: Severity): Issue['difficulty'] {
  if (severity === 'critical') return 'Medium';
  if (severity === 'warning') return 'Easy';
  return 'Easy';
}

function expectedImprovement(category: Issue['category'], severity: Severity): string {
  if (severity === 'passed') return 'Maintains current quality baseline.';
  const improvements: Record<Issue['category'], string> = {
    seo: severity === 'critical' ? 'Higher search and sharing readiness for the affected page.' : 'Cleaner metadata coverage.',
    performance: severity === 'critical' ? 'Noticeably faster loading or interaction on the affected viewport.' : 'Incremental loading improvement.',
    accessibility: severity === 'critical' ? 'Removes a blocker for assistive technology users.' : 'Improves WCAG coverage and navigation clarity.',
    'best-practices': 'Lower browser compatibility and security risk.',
    links: severity === 'critical' ? 'Restores a broken visitor path.' : 'Reduces avoidable redirects or unreachable destinations.',
    images: severity === 'critical' ? 'Restores missing visual content.' : 'Improves media quality and accessibility.',
    console: severity === 'critical' ? 'Prevents visible feature breakage or crashes.' : 'Reduces runtime noise and failed background behavior.',
  };
  return improvements[category];
}

function dedupeByKey<T>(items: T[], keyFn: (item: T) => string): Array<{ item: T; occurrences: number }> {
  const grouped = new Map<string, { item: T; occurrences: number }>();
  for (const item of items) {
    const key = keyFn(item);
    const existing = grouped.get(key);
    if (existing) existing.occurrences += 1;
    else grouped.set(key, { item, occurrences: 1 });
  }
  return [...grouped.values()];
}

function normalizeIssue(issue: Omit<Issue, 'id'>): Omit<Issue, 'id'> {
  return {
    whyThisMatters: defaultWhy(issue.category),
    whoIsAffected: defaultAudience(issue.category),
    currentImpact: issue.description,
    estimatedEffort: defaultEffort(issue.severity),
    difficulty: defaultDifficulty(issue.severity),
    expectedImprovement: expectedImprovement(issue.category, issue.severity),
    ...issue,
  };
}

interface ViewportAudit {
  viewport: Viewport;
  audit: LighthouseResult['audits'][number];
}

function lighthouseIssue(entries: ViewportAudit[]): Omit<Issue, 'id'> {
  const audit = entries[0].audit;
  const viewports = entries.map((entry) => entry.viewport);
  const worstScore = Math.min(...entries.map((entry) => entry.audit.score ?? 100));
  const severity: Severity = worstScore < 50 ? 'critical' : 'warning';
  const currentImpact = entries
    .map(({ viewport, audit: viewportAudit }) => {
      const label = viewportLabel(viewport);
      return viewportAudit.displayValue
        ? `${label} scan recorded ${viewportAudit.displayValue}.`
        : `${label} scan scored this check ${viewportAudit.score ?? 0}/100.`;
    })
    .join(' ');

  const known: Record<string, Partial<Omit<Issue, 'id' | 'severity' | 'category' | 'page' | 'viewports'>>> = {
    'landmark-one-main': {
      title: 'Main content area is not defined',
      description: 'The page does not expose a clear primary content landmark.',
      whyThisMatters: 'Screen reader users rely on landmarks to jump directly to the main content instead of listening through repeated navigation.',
      currentImpact,
      whoIsAffected: 'Screen reader and keyboard users.',
      howToFix: 'Wrap the primary page content in a single <main> element and keep repeated navigation/header content outside it.',
      estimatedEffort: '2–5 minutes',
      difficulty: 'Easy',
      expectedImprovement: 'Improves landmark navigation and accessibility scoring.',
    },
    'color-contrast': {
      title: 'Text contrast is too low',
      description: 'Some text does not have enough contrast against its background.',
      currentImpact,
      whoIsAffected: 'Low-vision users, mobile users outdoors, and anyone viewing the page on dim screens.',
      howToFix: 'Increase the foreground/background contrast for the affected text until it meets WCAG contrast thresholds.',
      estimatedEffort: '10–30 minutes',
      difficulty: 'Easy',
      expectedImprovement: 'Improves readability and accessibility scoring.',
    },
    'image-alt': {
      title: 'Images are missing accessible text',
      description: 'One or more informative images cannot be understood by assistive technology.',
      currentImpact,
      howToFix: 'Add meaningful alt text for informative images and alt="" for purely decorative images.',
      estimatedEffort: '5–20 minutes',
      difficulty: 'Easy',
      expectedImprovement: 'Improves screen reader context and image accessibility coverage.',
    },
    'unused-javascript': {
      title: 'Large JavaScript bundle slows down page loading',
      description: 'JavaScript is being downloaded but not executed during initial page load.',
      whyThisMatters: 'Unused scripts still cost bandwidth, parsing time, and battery before users can interact smoothly.',
      currentImpact,
      whoIsAffected: 'Mobile users, slower network users, and first-time visitors without cached assets.',
      howToFix: 'Lazy-load non-critical components, split large bundles, and remove dependencies that are not needed on this page.',
      estimatedEffort: '1–4 hours',
      difficulty: 'Medium',
      expectedImprovement: 'Can reduce blocking work and improve load responsiveness.',
    },
    'render-blocking-resources': {
      title: 'Render-blocking resources delay first paint',
      description: 'CSS or JavaScript is delaying the browser from showing useful page content.',
      currentImpact,
      howToFix: 'Inline critical CSS, defer non-critical JavaScript, and load non-essential styles after the first render.',
      estimatedEffort: '30–90 minutes',
      difficulty: 'Medium',
      expectedImprovement: 'Improves first paint and perceived loading speed.',
    },
    'largest-contentful-paint': {
      title: 'Main page content appears too late',
      description: 'The largest visible content element takes longer than expected to render.',
      currentImpact,
      howToFix: 'Optimize the hero image or main content resource, preload critical assets, and reduce render-blocking work.',
      estimatedEffort: '30–120 minutes',
      difficulty: 'Medium',
      expectedImprovement: 'Improves perceived load speed for the affected viewport.',
    },
    'uses-responsive-images': {
      title: 'Images are larger than the viewport needs',
      description: 'The browser downloads image data that is larger than necessary for the current screen.',
      currentImpact,
      howToFix: 'Serve responsive image sizes with srcset/sizes or an image component that generates viewport-appropriate variants.',
      estimatedEffort: '20–60 minutes',
      difficulty: 'Medium',
      expectedImprovement: 'Reduces image transfer size and speeds up loading.',
    },
    'document-title': {
      title: 'Page title is missing or unclear',
      description: 'The page title is not giving browsers and search engines a reliable page name.',
      currentImpact,
      howToFix: 'Add a concise, unique <title> that describes the page purpose.',
      estimatedEffort: '2–5 minutes',
      difficulty: 'Easy',
      expectedImprovement: 'Improves search result clarity and browser tab context.',
    },
    'meta-description': {
      title: 'Meta description is missing or unclear',
      description: 'The page lacks a useful summary for search snippets and sharing contexts.',
      currentImpact,
      howToFix: 'Add a concise meta description that explains the page value in plain language.',
      estimatedEffort: '5–10 minutes',
      difficulty: 'Easy',
      expectedImprovement: 'Improves snippet quality and SEO completeness.',
    },
    'is-crawlable': {
      title: 'Page may not be crawlable',
      description: 'Search engines may be blocked from discovering or indexing this page.',
      currentImpact,
      howToFix: 'Check robots directives, meta robots tags, and response headers so important pages can be crawled.',
      estimatedEffort: '10–30 minutes',
      difficulty: 'Medium',
      expectedImprovement: 'Improves search engine discoverability.',
    },
  };

  const label = viewportsLabel(viewports);
  // Lighthouse's own audit title/description are already human-phrased (e.g.
  // "Eliminate render-blocking resources"), just without markdown links. Use
  // them for audits we haven't hand-translated in `known` so unrelated
  // checks don't all collapse into the same generic sentence.
  const stripMarkdownLinks = (text: string) => text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  const fallbackTitle = audit.title || `${label} ${categoryLabel(audit.category)} issue needs attention`;
  const fallbackDescription = audit.description
    ? stripMarkdownLinks(audit.description)
    : `${label} ${categoryLabel(audit.category)} scan found a failing quality check.`;
  return normalizeIssue({
    severity,
    category: audit.category,
    viewports,
    title: known[audit.id]?.title ?? fallbackTitle,
    description: known[audit.id]?.description ?? fallbackDescription,
    page: pageLabel(audit.id ? audit.id : ''),
    currentImpact,
    howToFix: known[audit.id]?.howToFix ?? `Review the affected ${categoryLabel(audit.category)} behavior in ${label.toLowerCase()} mode and fix the resource, markup, or configuration causing the failing check.`,
    ...known[audit.id],
  });
}

function createIssues(input: {
  targetUrl: string;
  lighthouse: LighthouseResultSet;
  brokenLinks: BrokenLinksResult;
  seo: SeoResult;
  console: ConsoleScanResult;
  assets: AssetsResult;
  robots: RobotsResult;
  sitemap: SitemapResult;
  accessibility: AccessibilityResult;
}): Issue[] {
  const issues: Issue[] = [];
  let sequence = 0;
  const add = (issue: Omit<Issue, 'id'>) => issues.push({ id: `issue-${++sequence}`, ...normalizeIssue(issue) });

  const lighthouseAuditsById = new Map<string, ViewportAudit[]>();
  for (const result of [input.lighthouse.desktop, input.lighthouse.mobile]) {
    for (const audit of result.audits) {
      const key = audit.id || audit.title;
      const entries = lighthouseAuditsById.get(key) ?? [];
      entries.push({ viewport: result.viewport, audit });
      lighthouseAuditsById.set(key, entries);
    }
  }
  const lighthousePageUrl = input.lighthouse.desktop.url || input.lighthouse.mobile.url;
  for (const entries of lighthouseAuditsById.values()) {
    add({
      ...lighthouseIssue(entries),
      page: pageLabel(lighthousePageUrl),
    });
  }

  for (const page of input.seo.pages) {
    const definitions: Record<SeoResult['pages'][number]['issues'][number], {
      title: string;
      description: string;
      fix: string;
      impact: string;
      effort: string;
      difficulty: Issue['difficulty'];
    }> = {
      'missing-title': {
        title: 'Missing page title',
        description: 'The page has no non-empty <title> element.',
        fix: 'Add a unique, descriptive <title> element inside <head>.',
        impact: 'Browsers, search results, and assistive technologies do not get a reliable page name.',
        effort: '2–5 minutes',
        difficulty: 'Easy',
      },
      'missing-meta-description': {
        title: 'Missing meta description',
        description: 'The page has no non-empty meta description.',
        fix: 'Add a concise <meta name="description" content="…"> element.',
        impact: 'Search snippets and shared previews have less context to describe the page.',
        effort: '5–10 minutes',
        difficulty: 'Easy',
      },
      'missing-h1': {
        title: 'Missing H1 heading',
        description: 'The page has no non-empty H1 heading.',
        fix: 'Add one clear H1 that describes the primary page topic.',
        impact: 'Users and crawlers lose the clearest on-page signal for the page topic.',
        effort: '2–10 minutes',
        difficulty: 'Easy',
      },
      'missing-alt-text': {
        title: `${page.missingAltText} image${page.missingAltText === 1 ? '' : 's'} missing alt text`,
        description: 'One or more image elements have no alt attribute.',
        fix: 'Add meaningful alt text, or alt="" for images that are purely decorative.',
        impact: 'Assistive technology users may miss visual information that sighted users receive.',
        effort: '5–20 minutes',
        difficulty: 'Easy',
      },
      'missing-canonical': {
        title: 'Missing canonical URL',
        description: 'The page has no canonical link element.',
        fix: 'Add <link rel="canonical" href="…"> with the preferred absolute URL.',
        impact: 'Search engines have less certainty about the preferred URL for this content.',
        effort: '5–10 minutes',
        difficulty: 'Easy',
      },
      'missing-open-graph': {
        title: 'Missing Open Graph metadata',
        description: 'The page has no populated Open Graph meta properties.',
        fix: 'Add og:title, og:description, og:url, and og:image metadata.',
        impact: 'Shared links may appear generic or incomplete in social and messaging previews.',
        effort: '10–20 minutes',
        difficulty: 'Easy',
      },
    };

    for (const issueName of page.issues) {
      const definition = definitions[issueName];
      add({
        severity: ['missing-title', 'missing-meta-description', 'missing-h1'].includes(issueName)
          ? 'critical'
          : 'warning',
        category: issueName === 'missing-alt-text' ? 'images' : 'seo',
        title: definition.title,
        description: definition.description,
        page: pageLabel(page.url),
        howToFix: definition.fix,
        currentImpact: definition.impact,
        estimatedEffort: definition.effort,
        difficulty: definition.difficulty,
        expectedImprovement: expectedImprovement(issueName === 'missing-alt-text' ? 'accessibility' : 'seo', ['missing-title', 'missing-meta-description', 'missing-h1'].includes(issueName) ? 'critical' : 'warning'),
        visualEvidence: issueName === 'missing-alt-text'
          ? [{ type: 'element', label: 'Images without alt attributes', selector: 'img:not([alt])' }]
          : undefined,
      });
    }
  }

  for (const link of input.brokenLinks.brokenLinks) {
    add({
      severity: 'critical',
      category: 'links',
      title: `Broken link returned HTTP ${link.statusCode}`,
      description: `${link.url} returned an error response when checked.`,
      page: pageLabel(link.sourceUrl ?? link.url),
      element: link.url,
      howToFix: 'Update or remove the link, restore the destination, or add an appropriate redirect.',
      currentImpact: `Visitors following this link reach an HTTP ${link.statusCode} error instead of the expected page.`,
      estimatedEffort: '5–15 minutes',
      difficulty: 'Easy',
      visualEvidence: [{ type: 'network', label: `HTTP ${link.statusCode}`, url: link.url }],
    });
  }
  for (const link of input.brokenLinks.failedUrls) {
    add({
      severity: 'warning',
      category: 'links',
      title: 'Link could not be checked',
      description: `${link.url}: ${link.error ?? 'Request failed'}`,
      page: pageLabel(link.sourceUrl ?? link.url),
      element: link.url,
      howToFix: 'Confirm that the destination is publicly reachable and accepts automated HTTP requests.',
      currentImpact: 'SiteWatch could not verify whether this destination works for visitors.',
      visualEvidence: [{ type: 'network', label: 'Request failed', url: link.url, description: link.error }],
    });
  }
  for (const link of input.brokenLinks.redirects) {
    add({
      severity: 'warning',
      category: 'links',
      title: `Link redirects (HTTP ${link.statusCode})`,
      description: `${link.url} redirects${link.redirectUrl ? ` to ${link.redirectUrl}` : ''}.`,
      page: pageLabel(link.sourceUrl ?? link.url),
      element: link.url,
      howToFix: 'Point the source link directly at its final destination to avoid unnecessary hops.',
      currentImpact: 'The link adds an extra network hop before visitors reach the final destination.',
      estimatedEffort: '2–10 minutes',
      difficulty: 'Easy',
      visualEvidence: [{ type: 'network', label: `Redirect ${link.statusCode}`, url: link.url, description: link.redirectUrl }],
    });
  }

  for (const image of input.assets.missingImages) {
    add({
      severity: 'critical',
      category: 'images',
      title: 'Image failed to load',
      description: image.url
        ? `${image.url} returned ${image.statusCode ? `HTTP ${image.statusCode}` : image.error ?? 'an unsuccessful response'}.`
        : 'An image has an empty or unusable source.',
      page: pageLabel(image.pageUrl),
      element: image.url || '<img>',
      howToFix: 'Correct the image URL and verify that the asset returns a successful image response.',
      currentImpact: 'Visitors see missing visual content or a broken-image placeholder.',
      estimatedEffort: '5–15 minutes',
      difficulty: 'Easy',
      visualEvidence: [{ type: 'broken-image', label: 'Broken image source', url: image.url || undefined }],
    });
  }

  const repeatedNote = (occurrences: number) => (occurrences > 1 ? ` (repeated ${occurrences} times on this page during the scan)` : '');

  for (const { item: error, occurrences } of dedupeByKey(input.console.pageErrors, (e) => `${e.pageUrl} ${e.message}`)) {
    add({
      severity: 'critical',
      category: 'console',
      title: 'Unhandled page error',
      description: `${error.message}${repeatedNote(occurrences)}`,
      page: pageLabel(error.pageUrl),
      howToFix: 'Reproduce the error in the browser and fix the responsible JavaScript exception.',
      currentImpact: 'A JavaScript exception occurred while the page was running.',
      estimatedEffort: '30–120 minutes',
      difficulty: 'Medium',
    });
  }
  for (const { item: error, occurrences } of dedupeByKey(input.console.consoleErrors, (e) => `${e.pageUrl} ${e.source ?? ''} ${e.message}`)) {
    add({
      severity: 'warning',
      category: 'console',
      title: 'Browser console error',
      description: `${error.message}${repeatedNote(occurrences)}`,
      page: pageLabel(error.pageUrl),
      element: error.source,
      howToFix: 'Inspect the browser console and resolve the underlying application or resource error.',
      currentImpact: 'The browser logged an error during the scan.',
      estimatedEffort: '15–60 minutes',
      difficulty: 'Medium',
    });
  }
  const corsBlockedRequestKeys = new Set(
    input.console.consoleErrors
      .map((error) => {
        const match = error.message.match(/Access to fetch at '([^']+)'.*blocked by CORS policy/i);
        return match ? `${error.pageUrl} ${match[1]}` : null;
      })
      .filter((key): key is string => key !== null),
  );
  const nonCorsFailedRequests = input.console.failedNetworkRequests.filter(
    (request) => !corsBlockedRequestKeys.has(`${request.pageUrl} ${request.url}`),
  );

  for (const { item: request, occurrences } of dedupeByKey(nonCorsFailedRequests, (r) => `${r.pageUrl} ${r.method} ${r.url} ${r.error}`)) {
    add({
      severity: 'warning',
      category: 'console',
      title: 'Network request failed',
      description: `${request.method} ${request.url}: ${request.error}${repeatedNote(occurrences)}`,
      page: pageLabel(request.pageUrl),
      howToFix: 'Verify the request URL, server availability, CORS policy, and client-side request handling.',
      currentImpact: 'A browser request failed while rendering or interacting with the page.',
      estimatedEffort: '15–60 minutes',
      difficulty: 'Medium',
      visualEvidence: [{ type: 'network', label: `${request.method} request failed`, url: request.url, description: request.error }],
    });
  }

  for (const violation of input.accessibility.violations) {
    add({
      severity: ['critical', 'serious'].includes(violation.impact ?? '') ? 'critical' : 'warning',
      category: 'accessibility',
      title: violation.title,
      description: `axe-core rule “${violation.id}” failed on ${violation.targets.length} sampled element${violation.targets.length === 1 ? '' : 's'}.`,
      page: pageLabel(violation.pageUrl),
      element: violation.targets.join(', '),
      howToFix: 'Inspect the sampled element, fix the markup or styling that violates the rule, and retest with keyboard and screen reader navigation.',
      currentImpact: `${violation.targets.length} sampled element${violation.targets.length === 1 ? '' : 's'} failed the ${violation.id} accessibility rule.`,
      estimatedEffort: violation.targets.length > 3 ? '20–60 minutes' : '5–20 minutes',
      difficulty: violation.impact === 'critical' ? 'Medium' : 'Easy',
      visualEvidence: violation.targets.length
        ? [{ type: 'element', label: 'Affected accessibility target', selector: violation.targets[0] }]
        : undefined,
    });
  }

  add({
    severity: input.robots.accessible ? 'passed' : 'warning',
    category: 'seo',
    title: input.robots.accessible ? 'robots.txt is accessible' : 'robots.txt is unavailable',
    description: input.robots.accessible
      ? `robots.txt returned HTTP ${input.robots.statusCode}.`
      : input.robots.error ?? `robots.txt returned HTTP ${input.robots.statusCode ?? 'no response'}.`,
    page: '/robots.txt',
    howToFix: input.robots.accessible ? undefined : 'Publish a readable robots.txt file at the site root.',
    currentImpact: input.robots.accessible ? 'Search crawlers can retrieve robots.txt.' : 'Search crawlers may not receive crawl instructions from robots.txt.',
    expectedImprovement: input.robots.accessible ? 'Maintains crawl configuration visibility.' : 'Restores crawl instruction visibility.',
  });
  add({
    severity: input.sitemap.accessible && input.sitemap.validXml ? 'passed' : 'warning',
    category: 'seo',
    title: input.sitemap.accessible && input.sitemap.validXml ? 'XML sitemap is valid' : 'XML sitemap is unavailable or invalid',
    description: input.sitemap.accessible && input.sitemap.validXml
      ? `The sitemap contains ${input.sitemap.urlCount} URL${input.sitemap.urlCount === 1 ? '' : 's'}.`
      : input.sitemap.error ?? 'No valid XML sitemap was found.',
    page: pageLabel(input.sitemap.url),
    howToFix: input.sitemap.accessible && input.sitemap.validXml
      ? undefined
      : 'Publish valid sitemap XML and reference it from robots.txt.',
    currentImpact: input.sitemap.accessible && input.sitemap.validXml
      ? `${input.sitemap.urlCount} URL${input.sitemap.urlCount === 1 ? '' : 's'} are declared in the sitemap.`
      : 'Search engines may have less reliable discovery coverage for site URLs.',
    expectedImprovement: input.sitemap.accessible && input.sitemap.validXml
      ? 'Maintains URL discovery coverage.'
      : 'Improves URL discovery for search engines.',
  });
  add({
    severity: input.targetUrl.startsWith('https://') ? 'passed' : 'warning',
    category: 'best-practices',
    title: input.targetUrl.startsWith('https://') ? 'HTTPS is enabled' : 'Website does not use HTTPS',
    description: input.targetUrl.startsWith('https://')
      ? 'The scanned page uses an encrypted HTTPS connection.'
      : 'The scanned page was loaded over plain HTTP.',
    page: '/',
    howToFix: input.targetUrl.startsWith('https://') ? undefined : 'Install a TLS certificate and redirect all HTTP requests to HTTPS.',
    currentImpact: input.targetUrl.startsWith('https://')
      ? 'The entry page loaded over an encrypted connection.'
      : 'The entry page loaded without transport encryption.',
    expectedImprovement: input.targetUrl.startsWith('https://') ? 'Maintains secure transport.' : 'Protects visitors and improves browser trust signals.',
  });

  const severityRank: Record<Severity, number> = { critical: 0, warning: 1, passed: 2 };
  return issues.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
}

function createRecommendations(issues: Issue[]): Recommendation[] {
  const seen = new Set<string>();
  const actionable = issues.filter((issue) => issue.severity !== 'passed' && issue.howToFix);
  const recommendations: Recommendation[] = [];

  for (const issue of actionable) {
    const key = `${issue.category}:${issue.title.replace(/^\d+ /, '')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    recommendations.push({
      id: `recommendation-${recommendations.length + 1}`,
      priority: recommendations.length + 1,
      title: issue.title,
      description: issue.howToFix ?? issue.description,
      impact: issue.severity === 'critical' ? 'high' : 'medium',
      whyItWorks: issue.whyThisMatters,
      difficulty: issue.difficulty,
      estimatedTime: issue.estimatedEffort,
      expectedImprovement: issue.expectedImprovement,
    });
    if (recommendations.length === 6) break;
  }
  return recommendations;
}

function createSummary(domain: string, issues: Issue[], input: {
  lighthouse: LighthouseResultSet;
  brokenLinks: BrokenLinksResult;
  crawlerPages: number;
  accessibility: AccessibilityResult;
}): string {
  const critical = issues.filter((issue) => issue.severity === 'critical').length;
  const warnings = issues.filter((issue) => issue.severity === 'warning').length;
  const scoreText = [input.lighthouse.desktop, input.lighthouse.mobile]
    .map((result) => {
      const label = viewportLabel(result.viewport);
      if (!result.available) return `${label} performance scoring was unavailable: ${result.error ?? 'unknown error'}.`;
      return `${label} scores: performance ${result.scores.performance ?? 'N/A'}, SEO ${result.scores.seo ?? 'N/A'}, accessibility ${result.scores.accessibility ?? 'N/A'}, best practices ${result.scores.bestPractices ?? 'N/A'}.`;
    })
    .join(' ');

  return `${domain} was checked across ${input.crawlerPages} page${input.crawlerPages === 1 ? '' : 's'}. ${scoreText} The scanners found ${critical} critical issue${critical === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}, ${input.brokenLinks.brokenLinks.length} broken link${input.brokenLinks.brokenLinks.length === 1 ? '' : 's'}, and ${input.accessibility.violationCount} accessibility violation${input.accessibility.violationCount === 1 ? '' : 's'}.`;
}

function buildAiSummaryPrompt(report: Pick<ScanReport, 'domain' | 'scores' | 'meta' | 'issues'>): string {
  const critical = report.issues.filter((issue) => issue.severity === 'critical');
  const warnings = report.issues.filter((issue) => issue.severity === 'warning');
  const topIssues = [...critical, ...warnings]
    .slice(0, 8)
    .map((issue) => `- [${issue.severity}] ${issue.title} (${issue.category})`)
    .join('\n') || 'None — no critical or warning issues were found.';

  return `You are a website QA assistant writing for a non-technical stakeholder (not a developer). Write a concise 3-5 sentence executive summary of this website scan. Plain English, no jargon, no markdown headers, no bullet points in your answer.

Domain: ${report.domain}
Pages scanned: ${report.meta.pagesScanned}
Overall score: ${report.scores.overall ?? 'N/A'}/100
Desktop — performance ${report.scores.desktop.performance ?? 'N/A'}, SEO ${report.scores.desktop.seo ?? 'N/A'}, accessibility ${report.scores.desktop.accessibility ?? 'N/A'}, best practices ${report.scores.desktop.bestPractices ?? 'N/A'}
Mobile — performance ${report.scores.mobile.performance ?? 'N/A'}, SEO ${report.scores.mobile.seo ?? 'N/A'}, accessibility ${report.scores.mobile.accessibility ?? 'N/A'}, best practices ${report.scores.mobile.bestPractices ?? 'N/A'}
Critical issues: ${critical.length}
Warnings: ${warnings.length}

Top issues found:
${topIssues}

Write the summary now, plain text only.`;
}

async function generateAiSummary(
  fallback: string,
  report: Pick<ScanReport, 'domain' | 'scores' | 'meta' | 'issues'>,
  ai: { enableAi?: boolean; aiProvider?: AppSettings['aiProvider']; apiKey?: string },
): Promise<{ text: string; usedAi: boolean; note?: string }> {
  if (!ai.enableAi) return { text: fallback, usedAi: false, note: 'AI is turned off in Settings.' };
  if (!ai.apiKey) return { text: fallback, usedAi: false, note: 'No API key configured.' };
  if (!ai.aiProvider) return { text: fallback, usedAi: false, note: 'No AI provider selected.' };

  const provider = getAiProvider(ai.aiProvider, ai.apiKey);
  if (!provider) return { text: fallback, usedAi: false, note: `Provider "${ai.aiProvider}" is not wired up yet — only Gemini is supported so far.` };

  try {
    const text = await provider.generateText(buildAiSummaryPrompt(report), {
      timeoutMs: 12_000,
      maxRetries: 1,
      maxOutputTokens: 400,
    });
    if (!text.trim()) return { text: fallback, usedAi: false, note: 'AI returned an empty response.' };
    return { text: text.trim(), usedAi: true };
  } catch (error) {
    // AI must never block or fail a scan — keep the deterministic summary, but say why.
    return { text: fallback, usedAi: false, note: error instanceof Error ? error.message : 'AI request failed.' };
  }
}

function averageScores(scores: Array<number | null>): number | null {
  const available = scores.filter((value): value is number => value !== null);
  return available.length ? Math.round(available.reduce((total, value) => total + value, 0) / available.length) : null;
}

function categoryScores(result: LighthouseResult): CategoryScores {
  return {
    performance: result.scores.performance,
    seo: result.scores.seo,
    accessibility: result.scores.accessibility,
    bestPractices: result.scores.bestPractices,
  };
}

async function runLighthouseSet(url: string, options: ScannerOptions): Promise<LighthouseResultSet> {
  // NOTE: desktop and mobile runs must stay sequential — the lighthouse npm
  // package uses global performance.mark/measure internally, so two runs in
  // the same Node process concurrently (even against separate Chrome
  // instances) clobber each other's marks and fail with "start
  // lh:runner:gather performance mark has not been set". Confirmed by
  // testing Promise.all here directly.
  const desktop = options.emulateDesktop
    ? await runLighthouse(url, 'desktop')
    : skippedLighthouseResult(url, 'desktop');
  const mobile = options.emulateMobile
    ? await runLighthouse(url, 'mobile')
    : skippedLighthouseResult(url, 'mobile');

  return { desktop, mobile };
}

export async function scanWebsite(rawUrl: string, options: RunScanOptions = {}): Promise<ScanApiResponse> {
  const startedAt = Date.now();
  const onProgress = options.onProgress;
  onProgress?.('init', 'active', 'Validating the target and starting a protected browser session.');
  const target = await assertPublicWebUrl(rawUrl);
  onProgress?.('init', 'done');

  const scannerOptions: ScannerOptions = {
    maxPages: Math.min(50, Math.max(1, Math.floor(options.maxPages ?? 10))),
    scanDepth: Math.min(5, Math.max(0, Math.floor(options.scanDepth ?? 2))),
    emulateMobile: options.emulateMobile ?? true,
    emulateDesktop: options.emulateDesktop ?? true,
    signal: options.signal,
    onProgress,
  };
  if (!scannerOptions.emulateMobile && !scannerOptions.emulateDesktop) {
    scannerOptions.emulateDesktop = true;
  }

  onProgress?.('crawl', 'active', 'Opening the site and discovering internal pages.');
  const crawl = await crawlWebsite(target.toString(), scannerOptions);
  onProgress?.('crawl', 'done', `Crawled ${crawl.result.pagesCrawled} page${crawl.result.pagesCrawled === 1 ? '' : 's'}.`);

  const entryStatusCode = crawl.result.pages[0]?.statusCode ?? null;
  const blockedAccess = entryStatusCode !== null && BOT_PROTECTION_STATUS_CODES.has(entryStatusCode)
    ? {
        statusCode: entryStatusCode,
        message: `The site returned HTTP ${entryStatusCode} on the very first request. This usually means a bot-protection or WAF service (e.g. Cloudflare, Vercel Security Checkpoint) challenged or blocked the scanner before the real page loaded. The scores and issues below reflect whatever page was actually returned, not necessarily the live site — allowlist the scanner in your bot-protection settings and scan again.`,
      }
    : undefined;
  if (blockedAccess) {
    onProgress?.('crawl', 'active', `Warning: entry page returned HTTP ${blockedAccess.statusCode}, likely blocked by bot protection.`);
  }

  onProgress?.('console', 'active', 'Aggregating console, page, and failed request errors.');
  const consoleResult = analyzeConsoleErrors(crawl.snapshots);
  onProgress?.('console', 'done', `Collected ${consoleResult.consoleErrors.length + consoleResult.pageErrors.length} browser error${consoleResult.consoleErrors.length + consoleResult.pageErrors.length === 1 ? '' : 's'}.`);

  onProgress?.('accessibility', 'active', 'Aggregating axe-core WCAG checks.');
  const accessibility = analyzeAccessibility(crawl.snapshots);
  onProgress?.('accessibility', 'done', `Found ${accessibility.violationCount} accessibility violation${accessibility.violationCount === 1 ? '' : 's'}.`);

  onProgress?.('metadata', 'active', 'Checking page metadata, robots.txt, and sitemap XML.');
  const seo = analyzeSeo(crawl.snapshots);
  // Sitemap lookup depends on robots' sitemap references, so that pair stays
  // sequential — but the whole chain is independent of links/images/
  // lighthouse below, so it runs alongside them instead of blocking first.
  const metadataPromise = (async () => {
    const robots = await scanRobots(crawl.result.finalUrl, options.signal);
    const sitemap = await scanSitemap(crawl.result.finalUrl, robots.sitemapReferences, options.signal);
    onProgress?.('metadata', 'done', `Checked SEO metadata on ${seo.pagesChecked} page${seo.pagesChecked === 1 ? '' : 's'}.`);
    return { robots, sitemap };
  })();

  const totalImages = crawl.snapshots.reduce((count, snapshot) => count + snapshot.images.length, 0);
  onProgress?.('links', 'active', `Checking ${crawl.result.links.length} unique link${crawl.result.links.length === 1 ? '' : 's'} and ${totalImages} image${totalImages === 1 ? '' : 's'}.`);
  const brokenLinksPromise = checkBrokenLinks(crawl.result.links, options.signal, (checked, total) => {
    if (checked === total || checked % 10 === 0) onProgress?.('links', 'active', `Checked ${checked} of ${total} links.`);
  });
  const imagesPromise = checkImages(crawl.snapshots, options.signal);

  const lighthouseModes = [
    scannerOptions.emulateDesktop ? 'desktop' : undefined,
    scannerOptions.emulateMobile ? 'mobile' : undefined,
  ].filter(Boolean).join(' and ');
  onProgress?.('lighthouse', 'active', `Running ${lighthouseModes} Lighthouse checks on the entry page.`);
  const lighthousePromise = runLighthouseSet(crawl.result.finalUrl, scannerOptions);
  const [{ robots, sitemap }, brokenLinks, assets, lighthouse] = await Promise.all([
    metadataPromise,
    brokenLinksPromise,
    imagesPromise,
    lighthousePromise,
  ]);
  onProgress?.('links', 'done', `Found ${brokenLinks.brokenLinks.length} broken link${brokenLinks.brokenLinks.length === 1 ? '' : 's'}, ${brokenLinks.redirects.length} redirect${brokenLinks.redirects.length === 1 ? '' : 's'}, and ${assets.missingImages.length} broken image${assets.missingImages.length === 1 ? '' : 's'}.`);
  onProgress?.(
    'lighthouse',
    'done',
    [lighthouse.desktop, lighthouse.mobile].some((result) => result.available)
      ? 'Lighthouse viewport checks completed.'
      : 'Lighthouse was unavailable for the requested viewports.',
  );

  onProgress?.('report', 'active', 'Combining structured scanner results.');
  const issues = createIssues({
    targetUrl: crawl.result.finalUrl,
    lighthouse,
    brokenLinks,
    seo,
    console: consoleResult,
    assets,
    robots,
    sitemap,
    accessibility,
  });

  if (options.enableAi) {
    const targets = collectEvidenceTargets(brokenLinks, assets);
    if (targets.length) {
      onProgress?.('report', 'active', `Capturing screenshots of ${targets.length} broken element${targets.length === 1 ? '' : 's'}.`);
      try {
        const evidence = await captureVisualEvidence(targets, options.signal);
        for (const issue of issues) {
          const kind = issue.category === 'links' ? 'link' : issue.category === 'images' ? 'image' : null;
          if (!kind || !issue.element) continue;
          const dataUrl = evidence.get(evidenceKey(kind, issue.element));
          if (!dataUrl) continue;
          issue.visualEvidence = [
            ...(issue.visualEvidence ?? []),
            { type: 'screenshot', label: 'Where it appears on the page', dataUrl },
          ];
        }
      } catch {
        // Evidence capture is best-effort — the report ships without screenshots.
      }
    }
  }

  const desktopScores = categoryScores(lighthouse.desktop);
  const mobileScores = categoryScores(lighthouse.mobile);
  const overall = averageScores([
    ...Object.values(desktopScores),
    ...Object.values(mobileScores),
  ]);
  const domain = new URL(crawl.result.finalUrl).hostname.replace(/^www\./, '');
  const durationMs = Date.now() - startedAt;
  const report: ScanReport = {
    id: generateId(),
    url: crawl.result.finalUrl,
    domain,
    createdAt: Date.now(),
    durationMs,
    scores: {
      overall,
      desktop: desktopScores,
      mobile: mobileScores,
    },
    issues,
    aiSummary: createSummary(domain, issues, {
      lighthouse,
      brokenLinks,
      crawlerPages: crawl.result.pagesCrawled,
      accessibility,
    }),
    recommendations: createRecommendations(issues),
    pages: crawl.result.pages.map((page) => ({
      url: page.url,
      title: page.title || '(untitled)',
      statusCode: page.statusCode,
      loadTimeMs: page.loadTimeMs,
      issueCount: issues.filter((issue) => issue.page === pageLabel(page.url)).length,
    })),
    blockedAccess,
    meta: {
      pagesScanned: crawl.result.pagesCrawled,
      linksChecked: brokenLinks.checked,
      imagesChecked: assets.imagesChecked,
      consoleErrors: consoleResult.consoleErrors.length + consoleResult.pageErrors.length,
      internalLinks: crawl.result.internalLinks,
      externalLinks: crawl.result.externalLinks,
      brokenLinks: brokenLinks.brokenLinks.length,
      redirects: brokenLinks.redirects.length,
      failedRequests: consoleResult.failedNetworkRequests.length,
    },
  };

  const aiResult = await generateAiSummary(report.aiSummary, report, {
    enableAi: options.enableAi,
    aiProvider: options.aiProvider,
    apiKey: options.apiKey,
  });
  report.aiSummary = aiResult.text;
  report.aiUsed = aiResult.usedAi;
  report.aiNote = aiResult.note;

  const result: ScanApiResponse = {
    overview: {
      url: target.toString(),
      finalUrl: crawl.result.finalUrl,
      scannedAt: report.createdAt,
      durationMs,
      httpStatus: crawl.result.pages[0]?.statusCode ?? null,
      overallScore: overall,
      pagesCrawled: crawl.result.pagesCrawled,
      linksChecked: brokenLinks.checked,
      imagesChecked: assets.imagesChecked,
      consoleErrors: report.meta.consoleErrors,
    },
    lighthouse,
    crawler: crawl.result,
    brokenLinks,
    seo,
    console: consoleResult,
    assets,
    robots,
    sitemap,
    accessibility,
    report,
  };
  onProgress?.('report', 'done', aiResult.usedAi ? 'Report is ready (AI summary).' : `Report is ready (deterministic summary — ${aiResult.note ?? 'AI not used'}).`);
  return result;
}
