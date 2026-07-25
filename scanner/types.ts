import type {
  AccessibilityViolation,
  AppSettings,
  BrowserMessage,
  DiscoveredLink,
  FailedNetworkRequest,
  ImageResult,
  LayoutFinding,
  ScanStageId,
} from '@/lib/types';

export interface PageSnapshot {
  requestedUrl: string;
  url: string;
  title: string;
  statusCode: number | null;
  loadTimeMs: number;
  depth: number;
  html: string;
  links: DiscoveredLink[];
  images: ImageResult[];
  consoleErrors: BrowserMessage[];
  pageErrors: BrowserMessage[];
  failedNetworkRequests: FailedNetworkRequest[];
  accessibilityViolations: AccessibilityViolation[];
  layoutFindings: LayoutFinding[];
}

export type ProgressCallback = (
  stageId: ScanStageId,
  status: 'active' | 'done' | 'error',
  detail?: string,
) => void;

export interface ScannerOptions {
  maxPages: number;
  scanDepth: number;
  emulateMobile: boolean;
  emulateDesktop: boolean;
  signal?: AbortSignal;
  onProgress?: ProgressCallback;
  enableAi?: boolean;
  aiProvider?: AppSettings['aiProvider'];
  apiKey?: string;
}
