export type Severity = 'critical' | 'warning' | 'passed';
export type Score = number | null;
export type Viewport = 'desktop' | 'mobile';

export interface CategoryScores {
  performance: Score;
  seo: Score;
  accessibility: Score;
  bestPractices: Score;
}

export interface LighthouseMetrics {
  firstContentfulPaintMs: number | null;
  largestContentfulPaintMs: number | null;
  speedIndexMs: number | null;
  totalBlockingTimeMs: number | null;
  cumulativeLayoutShift: number | null;
}

export type IssueCategory =
  | 'seo'
  | 'performance'
  | 'accessibility'
  | 'best-practices'
  | 'links'
  | 'images'
  | 'console'
  | 'layout';

export type ScanStageId =
  | 'init'
  | 'crawl'
  | 'links'
  | 'lighthouse'
  | 'accessibility'
  | 'layout'
  | 'console'
  | 'metadata'
  | 'report';

export type StageStatus = 'pending' | 'active' | 'done' | 'error';

export interface ScanStage {
  id: ScanStageId;
  label: string;
  status: StageStatus;
  detail?: string;
}

export interface Issue {
  id: string;
  severity: Severity;
  category: IssueCategory;
  title: string;
  description: string;
  page: string;
  viewports?: Viewport[];
  element?: string;
  howToFix?: string;
  whyThisMatters?: string;
  currentImpact?: string;
  whoIsAffected?: string;
  estimatedEffort?: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard';
  expectedImprovement?: string;
  visualEvidence?: VisualEvidence[];
}

export interface VisualEvidence {
  type: 'screenshot' | 'element' | 'broken-image' | 'contrast' | 'network';
  label: string;
  description?: string;
  selector?: string;
  url?: string;
  /** Inline JPEG screenshot (data: URL) of the affected element, when captured. */
  dataUrl?: string;
}

export interface Recommendation {
  id: string;
  priority: number;
  title: string;
  description: string;
  impact: 'high' | 'medium' | 'low';
  whyItWorks?: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard';
  estimatedTime?: string;
  expectedImprovement?: string;
}

export interface IssueGroup {
  id: string;
  /** Short plain-English root-cause label, e.g. "Inconsistent color tokens across pages". */
  rootCause: string;
  /** 1-3 sentence explanation of why these issues share this cause. */
  explanation: string;
  /** Ids into ScanReport.issues — always length >= 2. */
  issueIds: string[];
  /** Worst severity among member issues. */
  severity: Severity;
}

export interface PageResult {
  url: string;
  title: string;
  statusCode: number | null;
  loadTimeMs: number;
  issueCount: number;
}

export interface ScanReport {
  id: string;
  url: string;
  domain: string;
  favicon?: string;
  createdAt: number;
  durationMs: number;
  scores: {
    overall: Score;
    desktop: CategoryScores;
    mobile: CategoryScores;
  };
  issues: Issue[];
  aiSummary: string;
  aiUsed?: boolean;
  aiNote?: string;
  issueGroups?: IssueGroup[];
  groupingUsed?: boolean;
  groupingNote?: string;
  recommendations: Recommendation[];
  pages: PageResult[];
  blockedAccess?: {
    statusCode: number | null;
    message: string;
  };
  meta: {
    pagesScanned: number;
    linksChecked: number;
    imagesChecked: number;
    consoleErrors: number;
    internalLinks: number;
    externalLinks: number;
    brokenLinks: number;
    redirects: number;
    failedRequests: number;
  };
}

export interface DiscoveredLink {
  url: string;
  sourceUrl: string;
  internal: boolean;
}

export interface CrawledPage {
  url: string;
  title: string;
  statusCode: number | null;
  loadTimeMs: number;
  depth: number;
}

export interface CrawlerResult {
  startUrl: string;
  finalUrl: string;
  pagesCrawled: number;
  internalLinks: number;
  externalLinks: number;
  pages: CrawledPage[];
  links: DiscoveredLink[];
}

export interface LinkCheckResult {
  url: string;
  sourceUrl?: string;
  statusCode: number | null;
  kind: 'ok' | 'broken' | 'redirect' | 'failed';
  redirectUrl?: string;
  error?: string;
}

export interface BrokenLinksResult {
  checked: number;
  brokenLinks: LinkCheckResult[];
  redirects: LinkCheckResult[];
  failedUrls: LinkCheckResult[];
  results: LinkCheckResult[];
}

export interface BrowserMessage {
  pageUrl: string;
  message: string;
  source?: string;
}

export interface FailedNetworkRequest {
  pageUrl: string;
  url: string;
  method: string;
  error: string;
}

export interface ConsoleScanResult {
  httpStatus: number | null;
  consoleErrors: BrowserMessage[];
  pageErrors: BrowserMessage[];
  failedNetworkRequests: FailedNetworkRequest[];
}

export interface ImageResult {
  pageUrl: string;
  url: string;
  alt: string | null;
}

export interface BrokenImageResult extends ImageResult {
  statusCode: number | null;
  error?: string;
}

export interface AssetsResult {
  imagesChecked: number;
  missingImages: BrokenImageResult[];
  images: ImageResult[];
}

export interface SeoPageResult {
  url: string;
  title: string | null;
  metaDescription: string | null;
  h1Count: number;
  missingAltText: number;
  canonical: string | null;
  hasOpenGraph: boolean;
  issues: Array<
    | 'missing-title'
    | 'missing-meta-description'
    | 'missing-h1'
    | 'missing-alt-text'
    | 'missing-canonical'
    | 'missing-open-graph'
  >;
}

export interface SeoResult {
  pagesChecked: number;
  pages: SeoPageResult[];
  totals: {
    missingTitle: number;
    missingMetaDescription: number;
    missingH1: number;
    missingAltText: number;
    missingCanonical: number;
    missingOpenGraph: number;
  };
}

export interface RobotsResult {
  url: string;
  exists: boolean;
  accessible: boolean;
  statusCode: number | null;
  sitemapReferences: string[];
  error?: string;
}

export interface SitemapResult {
  url: string;
  exists: boolean;
  accessible: boolean;
  statusCode: number | null;
  validXml: boolean;
  isIndex: boolean;
  urlCount: number;
  urls: string[];
  error?: string;
}

export interface LighthouseAudit {
  id: string;
  category: Exclude<IssueCategory, 'links' | 'images' | 'console' | 'layout'>;
  title: string;
  description: string;
  score: number | null;
  displayValue?: string;
}

export interface LighthouseResult {
  available: boolean;
  viewport: Viewport;
  url: string;
  scores: CategoryScores;
  metrics: LighthouseMetrics;
  audits: LighthouseAudit[];
  error?: string;
}

export interface LighthouseResultSet {
  desktop: LighthouseResult;
  mobile: LighthouseResult;
}

export interface AccessibilityViolation {
  pageUrl: string;
  id: string;
  impact: string | null;
  title: string;
  helpUrl: string;
  targets: string[];
}

export interface AccessibilityResult {
  pagesChecked: number;
  violationCount: number;
  violations: AccessibilityViolation[];
}

export interface LayoutFinding {
  pageUrl: string;
  kind: 'padding' | 'margin' | 'overlap' | 'overflow';
  /** Normalized, space-joined class tokens identifying the repeated component. Absent for 'overflow'. */
  classSignature?: string;
  /** Group size. Absent for 'overflow'. */
  elementCount?: number;
  /** Which box-model sides varied, e.g. ['padding-left', 'padding-right']. Only set for 'padding'/'margin'. */
  properties?: string[];
  /** Max variance in px, or overflow amount in px for 'overflow'. */
  deltaPx?: number;
}

export interface LayoutResult {
  pagesChecked: number;
  findings: LayoutFinding[];
}

export interface ScanOverview {
  url: string;
  finalUrl: string;
  scannedAt: number;
  durationMs: number;
  httpStatus: number | null;
  overallScore: Score;
  pagesCrawled: number;
  linksChecked: number;
  imagesChecked: number;
  consoleErrors: number;
}

export interface ScanApiResponse {
  overview: ScanOverview;
  lighthouse: LighthouseResultSet;
  crawler: CrawlerResult;
  brokenLinks: BrokenLinksResult;
  seo: SeoResult;
  console: ConsoleScanResult;
  assets: AssetsResult;
  robots: RobotsResult;
  sitemap: SitemapResult;
  accessibility: AccessibilityResult;
  report: ScanReport;
}

export interface ScanRequest {
  url: string;
  options?: {
    maxPages?: number;
    scanDepth?: number;
    emulateMobile?: boolean;
    emulateDesktop?: boolean;
    enableAi?: boolean;
    aiProvider?: AppSettings['aiProvider'];
    apiKey?: string;
  };
}

export interface ScanProgressEvent {
  type: 'stage' | 'log' | 'complete' | 'error';
  stageId?: ScanStageId;
  status?: StageStatus;
  detail?: string;
  result?: ScanApiResponse;
  report?: ScanReport;
  error?: string;
}

export interface AppSettings {
  enableAi: boolean;
  aiProvider: 'gpt-4o' | 'claude-3-5-sonnet' | 'gemini-1-5-pro' | 'local';
  apiKey: string;
  scanDepth: number;
  emulateMobile: boolean;
  emulateDesktop: boolean;
  maxPages: number;
  exportFormat: 'pdf' | 'json' | 'word' | 'rtf';
  includeAiInExport: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  enableAi: false,
  aiProvider: 'gpt-4o',
  apiKey: '',
  scanDepth: 3,
  emulateMobile: true,
  emulateDesktop: true,
  maxPages: 50,
  exportFormat: 'pdf',
  includeAiInExport: true,
};

export const SCAN_STAGES: ScanStage[] = [
  { id: 'init',          label: 'Initializing',                 status: 'pending' },
  { id: 'crawl',         label: 'Crawling pages',               status: 'pending' },
  { id: 'links',         label: 'Checking links',               status: 'pending' },
  { id: 'lighthouse',    label: 'Running Lighthouse',           status: 'pending' },
  { id: 'accessibility', label: 'Checking accessibility',       status: 'pending' },
  { id: 'layout',        label: 'Checking layout consistency',  status: 'pending' },
  { id: 'console',       label: 'Collecting browser errors',    status: 'pending' },
  { id: 'metadata',      label: 'Checking SEO and site files',  status: 'pending' },
  { id: 'report',        label: 'Generating report',            status: 'pending' },
];
